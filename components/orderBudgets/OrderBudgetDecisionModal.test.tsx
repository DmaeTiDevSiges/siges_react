import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockData = { approveOrderBudget: jest.fn(), rejectOrderBudget: jest.fn() };
const mockToastError = jest.fn();
jest.mock('../../services/dataService', () => ({ dataService: mockData }));
jest.mock('../../services/media/r2Service', () => ({ getMaxUploadBytes: () => null }));
jest.mock('sonner', () => ({ toast: { error: (m: string) => mockToastError(m), success: jest.fn() } }));

import type { OrderBudget } from '../../types';
import { OrderBudgetDecisionModal } from './OrderBudgetDecisionModal';

const budget = {
    id: '4', description: 'Bomba', status: 'waiting', initial: { services: 7000, materials: 3000, vehicles: 0 }, final: null, documents: [],
} as OrderBudget;
const onClose = jest.fn();
const onDecided = jest.fn();
const open = (mode: 'approve' | 'reject') =>
    render(<OrderBudgetDecisionModal budget={budget} mode={mode} onClose={onClose} onDecided={onDecided} />);
const type = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const confirm = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
    jest.clearAllMocks();
    mockData.approveOrderBudget.mockResolvedValue(undefined);
    mockData.rejectOrderBudget.mockResolvedValue(undefined);
});

const pdf = new File(['x'], 'novo.pdf', { type: 'application/pdf' });
const choose = (label: RegExp) => fireEvent.click(screen.getByLabelText(label));
const attach = (...files: File[]) => fireEvent.change(screen.getByLabelText(/Documento do novo orçamento/), { target: { files } });
const approvedWith = (approval: Record<string, unknown>) =>
    expect(mockData.approveOrderBudget).toHaveBeenCalledWith(budget, approval, expect.any(Function));

describe('aprovar', () => {
    it('exige informar se é o orçamento inicial ou um novo', () => {
        open('approve');
        expect(screen.queryByLabelText(/Serviços/)).toBeNull();
        confirm('Aprovar');
        expect(screen.getByRole('alert')).toHaveTextContent('Informe se está aprovando o orçamento inicial ou um novo orçamento.');
        expect(mockData.approveOrderBudget).not.toHaveBeenCalled();
    });

    it('orçamento inicial aprova com os valores iniciais, sem anexo e sem justificativa', async () => {
        open('approve');
        choose(/Orçamento inicial/);
        expect(screen.queryByLabelText(/Serviços/)).toBeNull();
        expect(screen.queryByLabelText(/Documento do novo orçamento/)).toBeNull();
        expect(screen.getByTestId('budget-difference')).toHaveTextContent('Valor final: R$ 10.000,00');
        confirm('Aprovar');
        await waitFor(() => expect(onDecided).toHaveBeenCalled());
        approvedWith({ source: 'initial', final: budget.initial, comments: '', files: [] });
    });

    it('novo orçamento exige o documento', () => {
        open('approve');
        choose(/Novo orçamento/);
        expect(screen.getByLabelText(/Serviços/)).toHaveValue('7.000,00');
        confirm('Aprovar');
        expect(screen.getByRole('alert')).toHaveTextContent('Anexe o documento do novo orçamento.');
        expect(mockData.approveOrderBudget).not.toHaveBeenCalled();
    });

    it('novo orçamento recusa arquivo de tipo não aceito', () => {
        open('approve');
        choose(/Novo orçamento/);
        attach(new File(['x'], 'virus.exe'));
        expect(screen.getByRole('alert')).toHaveTextContent('virus.exe');
        expect(screen.queryByRole('button', { name: 'Remover virus.exe' })).toBeNull();
    });

    it('novo orçamento com valor alterado recalcula a diferença e exige justificativa', async () => {
        open('approve');
        choose(/Novo orçamento/);
        attach(pdf);
        type(/Serviços/, '6.000,00');
        expect(screen.getByTestId('budget-difference').textContent!.replace(/\s/g, ' ')).toContain('(-10,0%) -R$ 1.000,00');
        confirm('Aprovar');
        expect(screen.getByRole('alert')).toHaveTextContent('Justifique a diferença entre o valor inicial e o final.');
        expect(mockData.approveOrderBudget).not.toHaveBeenCalled();
        type(/Justificativa/, ' desconto ');
        confirm('Aprovar');
        await waitFor(() => expect(onDecided).toHaveBeenCalled());
        approvedWith({ source: 'new', final: { services: 6000, materials: 3000, vehicles: 0 }, comments: 'desconto', files: [pdf] });
    });

    it('voltar para o orçamento inicial descarta valores e anexos do novo', async () => {
        open('approve');
        choose(/Novo orçamento/);
        attach(pdf);
        type(/Serviços/, '6.000,00');
        choose(/Orçamento inicial/);
        confirm('Aprovar');
        await waitFor(() => expect(onDecided).toHaveBeenCalled());
        approvedWith({ source: 'initial', final: budget.initial, comments: '', files: [] });
    });

    it('novo orçamento com total zero não é aprovado', () => {
        open('approve');
        choose(/Novo orçamento/);
        attach(pdf);
        type(/Serviços/, '');
        type(/Materiais/, '');
        type(/Justificativa/, 'x');
        confirm('Aprovar');
        expect(screen.getByRole('alert')).toHaveTextContent('O valor final deve ser maior que zero. Para recusar, use Rejeitar.');
        expect(mockData.approveOrderBudget).not.toHaveBeenCalled();
    });

    it('clique duplo decide uma vez', async () => {
        open('approve');
        choose(/Orçamento inicial/);
        const button = screen.getByRole('button', { name: 'Aprovar' });
        fireEvent.click(button);
        fireEvent.click(button);
        await waitFor(() => expect(onDecided).toHaveBeenCalled());
        expect(mockData.approveOrderBudget).toHaveBeenCalledTimes(1);
    });

    it('já decidido por outro: avisa e recarrega', async () => {
        mockData.approveOrderBudget.mockRejectedValue({ message: 'Este orçamento já foi decidido.' });
        open('approve');
        choose(/Orçamento inicial/);
        confirm('Aprovar');
        await waitFor(() => expect(onDecided).toHaveBeenCalled());
        expect(mockToastError).toHaveBeenCalledWith('Este orçamento já foi decidido.');
    });

    it('outro erro mantém o que foi digitado', async () => {
        mockData.approveOrderBudget.mockRejectedValue(new Error('rede'));
        open('approve');
        choose(/Novo orçamento/);
        attach(pdf);
        type(/Justificativa/, 'obs');
        confirm('Aprovar');
        await waitFor(() => expect(mockToastError).toHaveBeenCalledWith('rede'));
        expect(onDecided).not.toHaveBeenCalled();
        expect(screen.getByLabelText(/Justificativa/)).toHaveValue('obs');
        expect(screen.getByRole('button', { name: 'Remover novo.pdf' })).toBeInTheDocument();
    });
});

describe('com orçamento final já proposto em análise', () => {
    const proposed = {
        ...budget, final: { services: 5000, materials: 0, vehicles: 0 },
        documents: [{ id: '9', title: 'f', filePath: 'p', fileName: '9.pdf', originalFileName: 'final.pdf', fileSizeBytes: 10, stage: 'final' }],
    } as OrderBudget;

    it('novo orçamento vem preenchido e aprova sem anexar de novo', async () => {
        render(<OrderBudgetDecisionModal budget={proposed} mode="approve" onClose={onClose} onDecided={onDecided} />);
        choose(/Novo orçamento/);
        expect(screen.getByText('final.pdf')).toBeInTheDocument();
        expect(screen.getByLabelText(/Serviços/)).toHaveValue('5.000,00');
        type(/Justificativa/, 'negociado');
        confirm('Aprovar');
        await waitFor(() => expect(onDecided).toHaveBeenCalled());
        expect(mockData.approveOrderBudget).toHaveBeenCalledWith(proposed,
            { source: 'new', final: { services: 5000, materials: 0, vehicles: 0 }, comments: 'negociado', files: [] }, expect.any(Function));
    });
});

describe('rejeitar', () => {
    it('exige o motivo', async () => {
        open('reject');
        expect(screen.queryByLabelText(/Serviços/)).toBeNull();
        confirm('Rejeitar');
        expect(screen.getByRole('alert')).toHaveTextContent('Informe o motivo da rejeição.');
        type(/Motivo/, 'caro');
        confirm('Rejeitar');
        await waitFor(() => expect(onDecided).toHaveBeenCalled());
        expect(mockData.rejectOrderBudget).toHaveBeenCalledWith('4', 'caro');
    });
});
