import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FinancialDecisionMenu } from './FinancialDecisionMenu';

let mockOnline = true;
const mockApprove = jest.fn();
const mockReject = jest.fn();
jest.mock('../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isConnected: mockOnline }) }));
jest.mock('../../features', () => ({ isVehicleRentalEnabled: () => false }));
jest.mock('../../services/dataService', () => ({
    dataService: {
        approveVisitFinancial: (...a: any[]) => mockApprove(...a),
        rejectVisitFinancial: (...a: any[]) => mockReject(...a),
        getVisitVehiclePending: async () => ({ pending: false, estimated: 0 }),
    },
}));

const visit = { id: '9', servicesValue: 10, materialsValue: 0, vehiclesValue: 5 } as any;
const setup = () => {
    const parentClick = jest.fn();
    const onDone = jest.fn();
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <div onClick={parentClick}>
                <FinancialDecisionMenu visit={visit} userId="3" onDone={onDone} />
            </div>
        </QueryClientProvider>
    );
    return { parentClick, onDone };
};
const trigger = () => screen.getByRole('button', { name: 'Aprovar ou rejeitar custos' });

beforeEach(() => {
    mockOnline = true;
    mockApprove.mockReset().mockResolvedValue(true);
    mockReject.mockReset().mockResolvedValue(true);
});

describe('FinancialDecisionMenu', () => {
    it('é o ícone de análise e abre o menu sem abrir a visita', async () => {
        const { parentClick } = setup();
        expect(trigger()).toHaveTextContent('hourglass_top');
        await userEvent.click(trigger());
        expect(screen.getByRole('menuitem', { name: /aprovar/i })).toBeInTheDocument();
        expect(screen.getByRole('menuitem', { name: /rejeitar/i })).toBeInTheDocument();
        expect(parentClick).not.toHaveBeenCalled();
    });

    it('aprovar confirma e congela os valores', async () => {
        const { onDone, parentClick } = setup();
        await userEvent.click(trigger());
        await userEvent.click(screen.getByRole('menuitem', { name: /aprovar/i }));
        await userEvent.click(screen.getByRole('button', { name: /confirmar aprovação/i }));
        await waitFor(() => expect(mockApprove).toHaveBeenCalledWith('9', '3', {
            total: 15, services: 10, materials: 0, vehicles: 5, vehiclePending: false, vehicleEstimated: null,
        }));
        expect(onDone).toHaveBeenCalled();
        expect(parentClick).not.toHaveBeenCalled();
    });

    it('rejeitar exige motivo', async () => {
        const { onDone } = setup();
        await userEvent.click(trigger());
        await userEvent.click(screen.getByRole('menuitem', { name: /rejeitar/i }));
        const confirm = screen.getByRole('button', { name: /confirmar rejeição/i });
        await userEvent.type(screen.getByLabelText(/justificativa da rejeição/i), '   ');
        expect(confirm).toBeDisabled();
        await userEvent.clear(screen.getByLabelText(/justificativa da rejeição/i));
        await userEvent.type(screen.getByLabelText(/justificativa da rejeição/i), 'valor errado');
        await userEvent.click(confirm);
        await waitFor(() => expect(mockReject).toHaveBeenCalledWith('9', '3', 'valor errado'));
        expect(onDone).toHaveBeenCalled();
    });

    it('Esc fecha o menu', async () => {
        setup();
        await userEvent.click(trigger());
        await userEvent.keyboard('{Escape}');
        expect(screen.queryByRole('menuitem', { name: /aprovar/i })).toBeNull();
    });

    it('sem internet fica desabilitado', () => {
        mockOnline = false;
        setup();
        expect(trigger()).toBeDisabled();
        expect(trigger()).toHaveAttribute('title', 'Aprovar ou rejeitar só com internet.');
    });
});
