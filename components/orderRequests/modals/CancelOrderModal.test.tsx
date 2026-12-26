import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';

const hasActiveVisits = jest.fn();
jest.mock('../../../services/dataService', () => ({
    dataService: {
        getCancelReasons: async () => [{ id: 1, description: 'Duplicada' }],
        hasActiveVisits: (...a: unknown[]) => hasActiveVisits(...a),
        hasActiveChildOrders: async () => false,
        cancelOrder: jest.fn(),
    },
}));
jest.mock('../../../services/core/dashboardRefresh', () => ({ requestDashboardRefresh: jest.fn() }));
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { id: '1' } }) }));

import { CancelOrderModal } from './CancelOrderModal';

const open = (statusId: number) =>
    render(<CancelOrderModal isOpen onClose={() => undefined} order={{ id: '5', parentId: '4', orderMask: '10.1.2026', statusId } as never} />);

beforeEach(() => hasActiveVisits.mockReset());

describe('CancelOrderModal — OS com visita', () => {
    it.each([2, 3, 4, 5, 6, 8])('bloqueia na situação %i, sem texto técnico', async statusId => {
        hasActiveVisits.mockResolvedValue(true);
        open(statusId);
        expect(await screen.findByText('Não é possível cancelar uma OS que já tem visita registrada.')).toBeInTheDocument();
        expect(screen.getByPlaceholderText(/Detalhes ou observações/)).toBeDisabled();
    });

    it('sem visita, libera o motivo', async () => {
        hasActiveVisits.mockResolvedValue(false);
        open(5);
        await screen.findByText('Selecione um motivo...');
        expect(screen.queryByText(/Não é possível cancelar/)).not.toBeInTheDocument();
        await waitFor(() => expect(screen.getByPlaceholderText(/Detalhes ou observações/)).toBeEnabled());
    });

    it('se a conferência falhar, não deixa cancelar no escuro', async () => {
        const logged = jest.spyOn(console, 'error').mockImplementation(() => undefined);
        hasActiveVisits.mockRejectedValue(new Error('sem rede'));
        open(5);
        expect(await screen.findByText('Não foi possível conferir se o cancelamento é permitido. Feche e tente de novo.')).toBeInTheDocument();
        expect(screen.getByPlaceholderText(/Detalhes ou observações/)).toBeDisabled();
        logged.mockRestore();
    });
});
