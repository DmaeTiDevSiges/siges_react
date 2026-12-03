import React from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useVisitSetupGuard, prefetchVisitSetup, markVisitSetupConfirmed } from './useVisitSetupGuard';
import { dataService } from '../services/dataService';

jest.mock('../services/dataService', () => ({ dataService: { getVisitSetupConfirmation: jest.fn() } }));
const svc = dataService as unknown as Record<string, jest.Mock>;

const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
);
const open = { id: '70', ovTeamLeadId: '3', ovStatusId: 1, isFiled: false };
const run = (visit: any, userId = '3') => renderHook(() => useVisitSetupGuard(visit, userId), { wrapper });

beforeEach(() => { jest.clearAllMocks(); svc.getVisitSetupConfirmation.mockResolvedValue({ confirmedAt: null, confirmedBy: null }); });

describe('useVisitSetupGuard', () => {
    it('líder de visita aberta sem confirmação precisa do assistente', async () => {
        const { result } = run(open);
        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(result.current.needsSetup).toBe(true);
    });

    it('enquanto carrega não exige nem libera por engano', () => {
        const { result } = run(open);
        expect(result.current).toEqual({ needsSetup: false, loading: true });
    });

    it('visita já confirmada não precisa', async () => {
        svc.getVisitSetupConfirmation.mockResolvedValue({ confirmedAt: '2026-12-02T08:00:00', confirmedBy: '3' });
        const { result } = run(open);
        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(result.current.needsSetup).toBe(false);
    });

    it.each([
        ['quem não é o líder', { ...open, ovTeamLeadId: '9' }],
        ['visita encerrada', { ...open, ovStatusId: 2 }],
        ['visita arquivada', { ...open, isFiled: true }],
    ])('%s entra direto', async (_n, visit) => {
        const { result } = run(visit);
        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(result.current.needsSetup).toBe(false);
        expect(svc.getVisitSetupConfirmation).not.toHaveBeenCalled();
    });

    it('falha ao ler a confirmação não trava o líder em campo', async () => {
        svc.getVisitSetupConfirmation.mockRejectedValue(new Error('sem rede'));
        const { result } = run(open);
        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(result.current.needsSetup).toBe(false);
    });
});

describe('velocidade do assistente', () => {
    const withClient = (client: QueryClient) => ({ children }: { children: React.ReactNode }) =>
        <QueryClientProvider client={client}>{children}</QueryClientProvider>;

    it('com a confirmação lida em paralelo à visita, a tela não espera de novo', async () => {
        const client = new QueryClient();
        await prefetchVisitSetup(client, '70');
        const { result } = renderHook(() => useVisitSetupGuard(open, '3'), { wrapper: withClient(client) });
        expect(result.current).toEqual({ needsSetup: true, loading: false });
    });

    it('depois de confirmar, libera na hora sem reler do servidor', async () => {
        const client = new QueryClient();
        const { result } = renderHook(() => useVisitSetupGuard(open, '3'), { wrapper: withClient(client) });
        await waitFor(() => expect(result.current.needsSetup).toBe(true));
        const reads = svc.getVisitSetupConfirmation.mock.calls.length;
        markVisitSetupConfirmed(client, '70', '3');
        await waitFor(() => expect(result.current.needsSetup).toBe(false));
        expect(svc.getVisitSetupConfirmation.mock.calls.length).toBe(reads);
    });
});
