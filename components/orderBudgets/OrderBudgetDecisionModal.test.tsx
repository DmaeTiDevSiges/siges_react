import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockData = { approveOrderBudget: jest.fn(), rejectOrderBudget: jest.fn() };
const mockToastError = jest.fn();
jest.mock('../../services/dataService', () => ({ dataService: mockData }));
jest.mock('sonner', () => ({ toast: { error: (m: string) => mockToastError(m), success: jest.fn() } }));

import type { OrderBudget } from '../../types';
import { OrderBudgetDecisionModal } from './OrderBudgetDecisionModal';

const budget = {
    id: '4', description: 'Bomba', status: 'waiting', initial: { services: 7000, materials: 3000, vehicles: 0 }, final: null,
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

describe('aprovar', () => {
    it('abre com os valores iniciais e aprova sem justificativa', async () => {
        open('approve');
        expect(screen.getByLabelText(/Serviços/)).toHaveValue('7.000,00');
        confirm('Aprovar');
        await waitFor(() => expect(onDecided).toHaveBeenCalled());
        expect(mockData.approveOrderBudget).toHaveBeenCalledWith('4', budget.initial, '');
    });

    it('valor alterado recalcula a diferença e exige justificativa', async () => {
        open('approve');
        type(/Serviços/, '6.000,00');
        expect(screen.getByTestId('budget-difference').textContent!.replace(/\s/g, ' ')).toContain('-R$ 1.000,00 (-10,0%)');
        confirm('Aprovar');
        expect(screen.getByRole('alert')).toHaveTextContent('Justifique a diferença entre o valor inicial e o final.');
        expect(mockData.approveOrderBudget).not.toHaveBeenCalled();
        type(/Justificativa/, ' desconto ');
        confirm('Aprovar');
        await waitFor(() => expect(onDecided).toHaveBeenCalled());
        expect(mockData.approveOrderBudget).toHaveBeenCalledWith('4', { services: 6000, materials: 3000, vehicles: 0 }, 'desconto');
    });

    it('alterar e voltar ao original não exige justificativa', async () => {
        open('approve');
        type(/Serviços/, '6.000,00');
        type(/Serviços/, '7.000,00');
        confirm('Aprovar');
        await waitFor(() => expect(onDecided).toHaveBeenCalled());
    });

    it('total zero não é aprovado', () => {
        open('approve');
        type(/Serviços/, '');
        type(/Materiais/, '');
        type(/Justificativa/, 'x');
        confirm('Aprovar');
        expect(screen.getByRole('alert')).toHaveTextContent('O valor final deve ser maior que zero. Para recusar, use Rejeitar.');
        expect(mockData.approveOrderBudget).not.toHaveBeenCalled();
    });

    it('clique duplo decide uma vez', async () => {
        open('approve');
        const button = screen.getByRole('button', { name: 'Aprovar' });
        fireEvent.click(button);
        fireEvent.click(button);
        await waitFor(() => expect(onDecided).toHaveBeenCalled());
        expect(mockData.approveOrderBudget).toHaveBeenCalledTimes(1);
    });

    it('já decidido por outro: avisa e recarrega', async () => {
        mockData.approveOrderBudget.mockRejectedValue({ message: 'Este orçamento já foi decidido.' });
        open('approve');
        confirm('Aprovar');
        await waitFor(() => expect(onDecided).toHaveBeenCalled());
        expect(mockToastError).toHaveBeenCalledWith('Este orçamento já foi decidido.');
    });

    it('outro erro mantém o que foi digitado', async () => {
        mockData.approveOrderBudget.mockRejectedValue(new Error('rede'));
        open('approve');
        type(/Justificativa/, 'obs');
        confirm('Aprovar');
        await waitFor(() => expect(mockToastError).toHaveBeenCalledWith('rede'));
        expect(onDecided).not.toHaveBeenCalled();
        expect(screen.getByLabelText(/Justificativa/)).toHaveValue('obs');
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
