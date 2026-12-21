import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RevertFinancialApprovalButton } from './RevertFinancialApprovalButton';

let mockOnline = true;
const mockRevert = jest.fn();
jest.mock('../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isConnected: mockOnline }) }));
jest.mock('../../services/dataService', () => ({
    dataService: { revertVisitFinancialApproval: (...a: any[]) => mockRevert(...a) },
}));

const setup = () => {
    const parentClick = jest.fn();
    const onReverted = jest.fn();
    render(
        <div onClick={parentClick}>
            <RevertFinancialApprovalButton visitId="9" onReverted={onReverted} />
        </div>
    );
    return { parentClick, onReverted };
};
const button = () => screen.getByRole('button', { name: 'Estornar aprovação' });

beforeEach(() => {
    mockOnline = true;
    mockRevert.mockReset().mockResolvedValue(undefined);
});

describe('RevertFinancialApprovalButton', () => {
    it('abre o modal sem acionar o clique do card', async () => {
        const { parentClick } = setup();
        await userEvent.click(button());
        expect(screen.getByLabelText(/motivo do estorno/i)).toBeInTheDocument();
        await userEvent.click(screen.getByLabelText(/motivo do estorno/i));
        expect(parentClick).not.toHaveBeenCalled();
    });

    it('motivo em branco não confirma; com motivo estorna e avisa', async () => {
        const { onReverted, parentClick } = setup();
        await userEvent.click(button());
        const confirm = screen.getByRole('button', { name: /confirmar estorno/i });
        await userEvent.type(screen.getByLabelText(/motivo do estorno/i), '   ');
        expect(confirm).toBeDisabled();
        await userEvent.clear(screen.getByLabelText(/motivo do estorno/i));
        await userEvent.type(screen.getByLabelText(/motivo do estorno/i), 'valor errado');
        await userEvent.click(confirm);
        await waitFor(() => expect(mockRevert).toHaveBeenCalledWith('9', 'valor errado'));
        expect(onReverted).toHaveBeenCalled();
        expect(parentClick).not.toHaveBeenCalled();
    });

    it('é o ícone ↶ (undo) em vermelho, no lugar do ícone de aprovado', () => {
        setup();
        expect(button()).toHaveTextContent('undo');
        expect(button().className).toMatch(/\btext-red-600\b/);
        expect(button().className).not.toMatch(/\bbg-red-600\b|\bw-\[38px\]/);
    });

    it('sem internet fica desabilitado com aviso', () => {
        mockOnline = false;
        setup();
        expect(button()).toBeDisabled();
        expect(button()).toHaveAttribute('title', 'Estorno só com internet.');
    });
});
