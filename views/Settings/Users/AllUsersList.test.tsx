import { act, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockUpdateStatus = jest.fn();
const mockToast = { success: jest.fn(), error: jest.fn() };
jest.mock('sonner', () => ({ toast: mockToast }));
jest.mock('../../../services/core/supabase', () => ({ supabase: {} }));
jest.mock('../../../hooks/useLiveInvalidation', () => ({ useLiveInvalidation: () => {} }));
jest.mock('../../../components/ui/UserJobCode', () => ({ UserJobCode: () => null }));
jest.mock('../../../services/dataService', () => ({
    dataService: {
        getUsers: async () => [{ id: '7', uuid: 'u7', nameFull: 'Ana Souza', statusId: 2, statusName: 'Ativo', isAvailable: true }],
        updateUserStatus: (...a: unknown[]) => mockUpdateStatus(...a),
    },
}));

import { AllUsersList } from './AllUsersList';

const deactivate = async () => {
    render(<QueryClientProvider client={new QueryClient()}><AllUsersList /></QueryClientProvider>);
    await screen.findByText('Ana Souza');
    fireEvent.click(screen.getAllByText('Ativo').pop()!);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Desativar' })); });
};

describe('AllUsersList — inativar', () => {
    beforeEach(() => { localStorage.clear(); jest.clearAllMocks(); jest.spyOn(console, 'error').mockImplementation(() => {}); });
    afterEach(() => jest.restoreAllMocks());

    it('pessoa em visita: mostra o motivo e ela continua ativa', async () => {
        const message = 'A pessoa está com uma visita em andamento e não pode ser inativada.';
        mockUpdateStatus.mockRejectedValue({ code: '23514', message });
        await deactivate();
        expect(mockUpdateStatus).toHaveBeenCalledWith('7', 3);
        expect(mockToast.error).toHaveBeenCalledWith(message);
        expect(screen.queryByText('Inativo')).toBeNull();
    });

    it('outro erro mantém a mensagem geral', async () => {
        mockUpdateStatus.mockRejectedValue({ code: 'XX000', message: 'boom' });
        await deactivate();
        expect(mockToast.error).toHaveBeenCalledWith('Erro ao atualizar status.');
    });
});
