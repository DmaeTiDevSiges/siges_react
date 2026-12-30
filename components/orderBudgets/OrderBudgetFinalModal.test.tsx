import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockData = { proposeOrderBudgetFinal: jest.fn() };
const mockToastError = jest.fn();
jest.mock('../../services/dataService', () => ({ dataService: mockData }));
jest.mock('../../services/media/r2Service', () => ({ getMaxUploadBytes: () => null }));
jest.mock('sonner', () => ({ toast: { error: (m: string) => mockToastError(m), success: jest.fn() } }));

import type { OrderBudget } from '../../types';
import { OrderBudgetFinalModal } from './OrderBudgetFinalModal';

const doc = (id: string, name: string, stage: 'initial' | 'final') =>
    ({ id, title: name, filePath: 'p', fileName: `${id}.pdf`, originalFileName: name, fileSizeBytes: 10, stage });
const base = {
    id: '4', description: 'Bomba', status: 'waiting', initial: { services: 7000, materials: 3000, vehicles: 0 }, final: null,
    documents: [doc('1', 'inicial.pdf', 'initial')],
} as unknown as OrderBudget;
const onClose = jest.fn();
const onSaved = jest.fn();
const open = (budget: OrderBudget = base) => render(<OrderBudgetFinalModal budget={budget} onClose={onClose} onSaved={onSaved} />);
const pdf = new File(['x'], 'final.pdf', { type: 'application/pdf' });
const attach = (...files: File[]) => fireEvent.change(screen.getByLabelText(/Documento do orçamento final/), { target: { files } });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

beforeEach(() => {
    jest.clearAllMocks();
    mockData.proposeOrderBudgetFinal.mockResolvedValue(undefined);
});

it('primeira vez: vem com os valores iniciais e exige o documento', async () => {
    open();
    expect(screen.getByLabelText(/Serviços/)).toHaveValue('7.000,00');
    save();
    expect(screen.getByRole('alert')).toHaveTextContent('Anexe o documento do orçamento final.');
    attach(pdf);
    fireEvent.change(screen.getByLabelText(/Serviços/), { target: { value: '6.000,00' } });
    save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(mockData.proposeOrderBudgetFinal).toHaveBeenCalledWith(
        base, { final: { services: 6000, materials: 3000, vehicles: 0 }, files: [pdf], removeDocumentIds: [] }, expect.any(Function));
});

it('edição: vem com o final proposto; trocar o documento remove o anterior', async () => {
    open({ ...base, final: { services: 5000, materials: 0, vehicles: 0 }, documents: [...base.documents, doc('9', 'antigo-final.pdf', 'final')] });
    expect(screen.getByLabelText(/Serviços/)).toHaveValue('5.000,00');
    fireEvent.click(screen.getByRole('button', { name: 'Remover antigo-final.pdf' }));
    attach(pdf);
    save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(mockData.proposeOrderBudgetFinal.mock.calls[0][1]).toEqual(
        { final: { services: 5000, materials: 0, vehicles: 0 }, files: [pdf], removeDocumentIds: ['9'] });
});

it('rejeitado: explica que falta reenviar', () => {
    open({ ...base, status: 'rejected' });
    expect(screen.getByText(/Depois de salvar, use Reenviar para Análise/)).toBeInTheDocument();
    expect(screen.queryByText(/continua em análise/)).toBeNull();
});

it('total zero não salva', () => {
    open();
    attach(pdf);
    fireEvent.change(screen.getByLabelText(/Serviços/), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(/Materiais/), { target: { value: '' } });
    save();
    expect(screen.getByRole('alert')).toHaveTextContent('O valor final deve ser maior que zero.');
    expect(mockData.proposeOrderBudgetFinal).not.toHaveBeenCalled();
});

it('orçamento já decidido: avisa e recarrega', async () => {
    mockData.proposeOrderBudgetFinal.mockRejectedValue({ message: 'O orçamento final só pode ser alterado enquanto o orçamento está em análise.' });
    open();
    attach(pdf);
    save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(mockToastError).toHaveBeenCalled();
});
