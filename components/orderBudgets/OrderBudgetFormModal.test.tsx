import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockData = {
    createOrderBudget: jest.fn(), updateOrderBudget: jest.fn(),
    uploadOrderBudgetDocument: jest.fn(), deleteOrderBudgetDocument: jest.fn(),
};
const mockToastError = jest.fn();
jest.mock('../../services/dataService', () => ({ dataService: mockData }));
jest.mock('../../services/media/r2Service', () => ({ getMaxUploadBytes: () => 25 * 1024 * 1024 }));
jest.mock('../../utils/formatters', () => ({
    ...jest.requireActual('../../utils/formatters'), getBrazilDateInputValue: () => '2026-12-17',
}));
jest.mock('sonner', () => ({ toast: { error: (m: string) => mockToastError(m), success: jest.fn() } }));

import type { OrderBudget } from '../../types';
import { OrderBudgetFormModal } from './OrderBudgetFormModal';

const ref = { id: '4', orderId: '9', companyId: '3' };
const file = (name: string, content = 'x') => new File([content], name);
const onClose = jest.fn();
const onSaved = jest.fn();
const budget: OrderBudget = {
    ...ref, companyDescription: 'Empresa X', description: 'Bomba', number: '154', budgetDate: '2026-12-10', expiresAt: null, notes: '',
    status: 'draft', initial: { services: 10, materials: 0, vehicles: 0 }, final: null, decisionComments: '',
    documents: [{ id: '2', title: 'proposta', filePath: 'p', fileName: 'a.pdf', originalFileName: 'proposta.pdf', fileSizeBytes: 10, stage: 'initial' }],
    finalSource: null,
};
const open = (current?: OrderBudget) =>
    render(<OrderBudgetFormModal orderId="9" companyName="Empresa X" budget={current} onClose={onClose} onSaved={onSaved} />);
const describeBudget = (text: string) => fireEvent.change(screen.getByLabelText(/Descrição/), { target: { value: text } });
const pick = (...files: File[]) => fireEvent.change(screen.getByLabelText(/Documentos/), { target: { files } });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
const uploaded = () => mockData.uploadOrderBudgetDocument.mock.calls.map(call => call[1].name);

beforeEach(() => {
    jest.clearAllMocks();
    mockData.createOrderBudget.mockResolvedValue(ref);
    mockData.updateOrderBudget.mockResolvedValue(undefined);
    mockData.uploadOrderBudgetDocument.mockResolvedValue(undefined);
    mockData.deleteOrderBudgetDocument.mockResolvedValue(undefined);
});

describe('OrderBudgetFormModal', () => {
    it('mostra a empresa como texto e a data de hoje', () => {
        open();
        expect(screen.getByText('Empresa X')).toBeInTheDocument();
        expect(screen.queryByLabelText(/Empresa/)).toBeNull();
        expect(screen.getByLabelText(/^Data/)).toHaveValue('2026-12-17');
    });

    it('cria uma vez e envia todos os arquivos', async () => {
        open();
        describeBudget('Bomba');
        fireEvent.change(screen.getByLabelText(/Serviços/), { target: { value: '7.000,00' } });
        expect(screen.getByText('Total').parentElement).toHaveTextContent('7.000,00');
        pick(file('a.pdf'), file('b.xlsx'), file('c.png'));
        save();
        await waitFor(() => expect(onSaved).toHaveBeenCalled());
        expect(mockData.createOrderBudget).toHaveBeenCalledTimes(1);
        expect(mockData.createOrderBudget).toHaveBeenCalledWith('9', expect.objectContaining({
            description: 'Bomba', budgetDate: '2026-12-17', expiresAt: null, initial: { services: 7000, materials: 0, vehicles: 0 },
        }));
        expect(mockData.uploadOrderBudgetDocument.mock.calls[0][0]).toEqual(ref);
        expect(uploaded()).toEqual(['a.pdf', 'b.xlsx', 'c.png']);
    });

    it('sem descrição não salva', () => {
        open();
        save();
        expect(screen.getByRole('alert')).toHaveTextContent('Preencha a descrição e a data.');
        expect(mockData.createOrderBudget).not.toHaveBeenCalled();
    });

    it('recusa o arquivo inválido pelo nome e mantém os válidos', () => {
        open();
        pick(file('a.pdf'), file('virus.html'));
        expect(screen.getByRole('alert')).toHaveTextContent('virus.html: Envie PDF, imagem (JPG ou PNG), Word ou Excel.');
        expect(screen.getByText('a.pdf')).toBeInTheDocument();
        expect(screen.queryByText('virus.html')).toBeNull();
    });

    it('arquivo escolhido pode ser retirado antes de salvar', async () => {
        open();
        describeBudget('Bomba');
        pick(file('a.pdf'), file('b.pdf'));
        fireEvent.click(screen.getByRole('button', { name: 'Remover a.pdf' }));
        save();
        await waitFor(() => expect(onSaved).toHaveBeenCalled());
        expect(uploaded()).toEqual(['b.pdf']);
    });

    it('falha no 2º arquivo: não duplica o orçamento e reenvia só os que faltam', async () => {
        mockData.uploadOrderBudgetDocument.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('rede'));
        open();
        describeBudget('Bomba');
        pick(file('a.pdf'), file('b.pdf'), file('c.pdf'));
        save();
        expect(await screen.findByRole('alert')).toHaveTextContent('O orçamento foi salvo, mas faltou enviar: b.pdf, c.pdf. (rede)');
        expect(onSaved).not.toHaveBeenCalled();
        mockData.uploadOrderBudgetDocument.mockClear();
        describeBudget('Bomba 2');
        save();
        await waitFor(() => expect(onSaved).toHaveBeenCalled());
        expect(mockData.createOrderBudget).toHaveBeenCalledTimes(1);
        expect(mockData.updateOrderBudget).toHaveBeenCalledWith('4', expect.objectContaining({ description: 'Bomba 2' }));
        expect(uploaded()).toEqual(['b.pdf', 'c.pdf']);
    });

    it('novo envio sem mudar campos não exige permissão de editar', async () => {
        mockData.uploadOrderBudgetDocument.mockRejectedValueOnce(new Error('rede'));
        open();
        describeBudget('Bomba');
        pick(file('a.pdf'));
        save();
        await screen.findByRole('alert');
        save();
        await waitFor(() => expect(onSaved).toHaveBeenCalled());
        expect(mockData.updateOrderBudget).not.toHaveBeenCalled();
    });

    it('fechar depois de salvo em parte atualiza a lista', async () => {
        mockData.uploadOrderBudgetDocument.mockRejectedValueOnce(new Error('rede'));
        open();
        describeBudget('Bomba');
        pick(file('a.pdf'));
        save();
        await screen.findByRole('alert');
        fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
        expect(onSaved).toHaveBeenCalled();
        expect(onClose).not.toHaveBeenCalled();
    });

    it('não fecha durante o envio', async () => {
        mockData.createOrderBudget.mockReturnValue(new Promise(() => { }));
        open();
        describeBudget('Bomba');
        save();
        fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
        expect(onClose).not.toHaveBeenCalled();
        expect(onSaved).not.toHaveBeenCalled();
    });

    it('na edição carrega os dados, e remover anexo pede confirmação', async () => {
        open(budget);
        expect(screen.getByLabelText(/Descrição/)).toHaveValue('Bomba');
        fireEvent.click(screen.getByRole('button', { name: 'Remover proposta.pdf' }));
        expect(mockData.deleteOrderBudgetDocument).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'EXCLUIR' }));
        await waitFor(() => expect(screen.queryByText('proposta.pdf')).toBeNull());
        expect(mockData.deleteOrderBudgetDocument).toHaveBeenCalledWith('2');
    });

    it('erro ao criar mantém o formulário com a mensagem do banco', async () => {
        mockData.createOrderBudget.mockRejectedValue({ message: 'Seu usuário não tem empresa cadastrada.' });
        open();
        describeBudget('Bomba');
        save();
        await waitFor(() => expect(mockToastError).toHaveBeenCalledWith('Seu usuário não tem empresa cadastrada.'));
        expect(screen.getByLabelText(/Descrição/)).toHaveValue('Bomba');
    });

    it('anexo recusado porque o orçamento já foi enviado: avisa e recarrega a lista', async () => {
        mockData.uploadOrderBudgetDocument.mockRejectedValue({ message: 'O orçamento não está mais em rascunho.' });
        open(budget);
        pick(file('a.pdf'));
        save();
        await waitFor(() => expect(onSaved).toHaveBeenCalled());
        expect(mockToastError).toHaveBeenCalledWith('O orçamento não está mais em rascunho.');
    });

    it('arrastar arquivos para a área de documentos também anexa', () => {
        open();
        const zone = screen.getByText('Documentos (PDF, imagem, Word ou Excel)').closest('label')!;
        fireEvent.drop(zone, { dataTransfer: { files: [file('planilha.xlsx')] } });
        expect(screen.getByText('planilha.xlsx')).toBeInTheDocument();
    });
});
