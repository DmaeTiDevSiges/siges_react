import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OrderVisitFinancialDetail } from './OrderVisitFinancialDetail';

let mockCanCosts = true;
let mockOnline = true;
const mockRevert = jest.fn();
const mockGetRevert = jest.fn();
const mockApprove = jest.fn();
const mockReject = jest.fn();

jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: () => mockCanCosts }) }));
jest.mock('../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isConnected: mockOnline }) }));
jest.mock('../../features', () => ({
    isFinancialApprovalEnabled: () => true,
    isVehicleRentalEnabled: () => false,
    VISIT_COSTS_STATUS_CONFIG: {},
}));
jest.mock('../../services/dataService', () => ({
    dataService: {
        revertVisitFinancialApproval: (...a: any[]) => mockRevert(...a),
        getVisitCostsRevert: (...a: any[]) => mockGetRevert(...a),
        approveVisitFinancial: (...a: any[]) => mockApprove(...a),
        rejectVisitFinancial: (...a: any[]) => mockReject(...a),
        getVisitVehiclePending: async () => ({ pending: false, estimated: 0 }),
    },
}));

const renderDetail = (props: React.ComponentProps<typeof OrderVisitFinancialDetail>) =>
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <OrderVisitFinancialDetail {...props} />
        </QueryClientProvider>
    );

const approved = {
    id: '1', ovProcessingId: 5, ovCostsStatus: 'approved',
    ovCostsApprovedAt: '2026-12-20T10:00:00', ovCostsApprovedUserNameShort: 'Bia', totalValue: 10,
} as any;
const user = { id: '3' } as any;
const revertButton = () => screen.queryByRole('button', { name: /estornar aprovação/i });

beforeEach(() => {
    mockCanCosts = true;
    mockOnline = true;
    mockRevert.mockReset().mockResolvedValue(undefined);
    mockGetRevert.mockReset().mockResolvedValue(null);
    mockApprove.mockReset().mockResolvedValue(true);
    mockReject.mockReset().mockResolvedValue(true);
    jest.spyOn(window, 'alert').mockImplementation(() => {});
});

describe('OrderVisitFinancialDetail - permissão de custos', () => {
    it.each([[true, 1], [false, 0]])('com permissão %s: botões de envio = %s', (can, count) => {
        mockCanCosts = can;
        renderDetail({ visit: { id: '1', ovProcessingId: 5, ovCostsStatus: 'pending', totalValue: 10 } as any });
        expect(screen.queryAllByRole('button', { name: /enviar para análise/i })).toHaveLength(count);
    });
});

describe('OrderVisitFinancialDetail - estorno da aprovação', () => {
    it('aprovador online: botão habilitado', () => {
        renderDetail({ visit: approved, isApprover: true, currentUser: user });
        expect(revertButton()).toBeEnabled();
    });

    it('quem não aprova não vê o botão', () => {
        renderDetail({ visit: approved, isApprover: false, currentUser: user });
        expect(revertButton()).toBeNull();
    });

    it('visita arquivada não mostra o botão', () => {
        renderDetail({ visit: { ...approved, isFiled: true }, isApprover: true, currentUser: user });
        expect(revertButton()).toBeNull();
    });

    it('offline: botão desabilitado e aviso', () => {
        mockOnline = false;
        renderDetail({ visit: approved, isApprover: true, currentUser: user });
        expect(screen.getByText('Estorno só com internet.')).toBeInTheDocument();
        expect(revertButton()).toBeDisabled();
    });

    it('motivo em branco não confirma; com motivo chama o estorno e avisa a tela', async () => {
        const onVisitUpdated = jest.fn();
        renderDetail({ visit: approved, isApprover: true, currentUser: user, onVisitUpdated });
        await waitFor(() => expect(revertButton()).toBeEnabled());
        await userEvent.click(revertButton()!);
        const confirm = screen.getByRole('button', { name: /confirmar estorno/i });
        const reason = screen.getByLabelText(/motivo do estorno/i);
        await userEvent.type(reason, '   ');
        expect(confirm).toBeDisabled();
        await userEvent.clear(reason);
        await userEvent.type(reason, 'valor errado');
        await userEvent.click(confirm);
        await waitFor(() => expect(mockRevert).toHaveBeenCalledWith('1', 'valor errado'));
        expect(onVisitUpdated).toHaveBeenCalled();
    });

    it('recusa do banco aparece para o usuário', async () => {
        mockRevert.mockRejectedValue(new Error('Só é possível estornar custos aprovados.'));
        renderDetail({ visit: approved, isApprover: true, currentUser: user });
        await waitFor(() => expect(revertButton()).toBeEnabled());
        await userEvent.click(revertButton()!);
        await userEvent.type(screen.getByLabelText(/motivo do estorno/i), 'x');
        await userEvent.click(screen.getByRole('button', { name: /confirmar estorno/i }));
        await waitFor(() => expect(window.alert).toHaveBeenCalledWith('Só é possível estornar custos aprovados.'));
    });
});

describe('OrderVisitFinancialDetail - aviso de estorno', () => {
    const rejected = {
        id: '1', ovProcessingId: 5, ovCostsStatus: 'rejected', totalValue: 10,
        ovCostsRejectedAt: '2026-12-21T09:00:00', ovCostsRejectedUserNameShort: 'Ana',
        ovCostsRejectionReason: 'valor errado',
    } as any;

    it('rejeição vinda do estorno mostra o aviso de estorno', async () => {
        mockGetRevert.mockResolvedValue({ revertedAt: '2026-12-21T09:00:00', revertedUserId: '3', reason: 'valor errado' });
        renderDetail({ visit: rejected });
        expect(await screen.findByText(/aprovação estornada por/i)).toBeInTheDocument();
        expect(screen.getByText(/motivo do estorno:/i)).toBeInTheDocument();
        expect(screen.queryByText(/rejeitado por/i)).toBeNull();
    });

    it('rejeição comum depois de um estorno antigo mostra "Rejeitado por"', async () => {
        mockGetRevert.mockResolvedValue({ revertedAt: '2026-12-20T08:00:00', revertedUserId: '3', reason: 'antigo' });
        renderDetail({ visit: rejected });
        await waitFor(() => expect(mockGetRevert).toHaveBeenCalledWith('1'));
        expect(screen.getByText(/rejeitado por/i)).toBeInTheDocument();
        expect(screen.queryByText(/aprovação estornada por/i)).toBeNull();
    });
});

describe('OrderVisitFinancialDetail - aprovar e rejeitar (aba Financeiro)', () => {
    const waiting = { id: '1', ovProcessingId: 5, ovCostsStatus: 'waiting', servicesValue: 10, materialsValue: 2, vehiclesValue: 5 } as any;

    it('aprovar congela os valores da visita', async () => {
        const onVisitUpdated = jest.fn();
        renderDetail({ visit: waiting, isApprover: true, currentUser: user, onVisitUpdated });
        await userEvent.click(screen.getByRole('button', { name: 'APROVAR' }));
        await userEvent.click(screen.getByRole('button', { name: /confirmar aprovação/i }));
        await waitFor(() => expect(mockApprove).toHaveBeenCalledWith('1', '3', {
            total: 17, services: 10, materials: 2, vehicles: 5, vehiclePending: false, vehicleEstimated: null,
        }));
        expect(onVisitUpdated).toHaveBeenCalled();
    });

    it('rejeitar exige motivo e envia o motivo', async () => {
        renderDetail({ visit: waiting, isApprover: true, currentUser: user });
        await userEvent.click(screen.getByRole('button', { name: 'REJEITAR' }));
        const confirm = screen.getByRole('button', { name: /confirmar rejeição/i });
        expect(confirm).toBeDisabled();
        await userEvent.type(screen.getByLabelText(/justificativa da rejeição/i), 'valor errado');
        await userEvent.click(confirm);
        await waitFor(() => expect(mockReject).toHaveBeenCalledWith('1', '3', 'valor errado'));
    });
});

