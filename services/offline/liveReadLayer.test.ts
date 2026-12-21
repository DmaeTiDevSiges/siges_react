// Camada real: a tela recebe a cópia no prazo; o download (serverData) espera o servidor.
jest.mock('./offlineConfig', () => {
    const { createMemoryStore } = require('./store/memoryStore');
    const store = createMemoryStore();
    return { getOfflineStore: () => store, isOfflinePlatform: () => true, isOfflineSupported: () => true, isOnline: () => true };
});
jest.mock('./offlineSync', () => ({
    getOutbox: () => null, getOfflineSyncState: () => ({ summary: { pending: 0, errors: 0, total: 0 } }),
    hasUnsentFor: () => false, hasUnsentForScope: () => false,
    initOfflineSync: jest.fn(), startOfflineSync: jest.fn(), scheduleSync: jest.fn(), syncNow: jest.fn(),
}));
jest.mock('../core/supabase', () => ({ supabase: {}, readStoredSessionUserId: async () => 'uuid-1' }));
jest.mock('../core/networkService', () => ({ networkService: { subscribe: () => () => {}, isInitialized: () => false, isConnected: () => true } }));
jest.mock('../media/imageCompressionService', () => ({ compressAndGenerateVariants: jest.fn() }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: () => '' }));
jest.mock('sonner', () => ({ toast: { warning: jest.fn(), info: jest.fn(), error: jest.fn(), success: jest.fn() } }));

import { installOfflineLayer } from './offlineLayer';
import { serverData } from './serverData';

let delay = 0;
let answer = 'primeira';
const api: any = {
    getOrderVisitTeam: (_id: string) => new Promise(r => setTimeout(() => r(answer), delay)),
    getActiveOrderVisit: (_id: string) => new Promise(r => setTimeout(() => r(answer), delay)),
    deleteOrderVisit: async () => true,
    revertVisitFinancialApproval: async () => undefined,
    submitVisitCosts: async () => true,
    approveVisitFinancial: async () => true,
    rejectVisitFinancial: async () => true,
    resetVisitCostsStatus: async () => true,
};
installOfflineLayer(api);

describe('prazo na camada offline', () => {
    afterEach(() => jest.useRealTimers());

    it('tela recebe a cópia; download espera o servidor', async () => {
        expect(await api.getOrderVisitTeam('1')).toBe('primeira');
        await new Promise(r => setTimeout(r, 10));
        jest.useFakeTimers();
        delay = 5000;
        answer = 'segunda';
        const screen = api.getOrderVisitTeam('1');
        const download = serverData(api).getOrderVisitTeam('1');
        await jest.advanceTimersByTimeAsync(2000);
        expect(await screen).toBe('primeira');
        await jest.advanceTimersByTimeAsync(3000);
        expect(await download).toBe('segunda');
    });

    it('depois de uma gravação que não atualiza a cópia, a tela espera o servidor', async () => {
        delay = 0;
        answer = 'antes';
        await api.getOrderVisitTeam('2');
        await new Promise(r => setTimeout(r, 10));
        await api.deleteOrderVisit('2');
        jest.useFakeTimers();
        delay = 5000;
        answer = 'depois';
        const screen = api.getOrderVisitTeam('2');
        await jest.advanceTimersByTimeAsync(5000);
        expect(await screen).toBe('depois');
    });

    it('depois do estorno da aprovação financeira, a visita vem do servidor', async () => {
        delay = 0;
        answer = 'aprovada';
        await api.getActiveOrderVisit('3');
        await new Promise(r => setTimeout(r, 10));
        await api.revertVisitFinancialApproval('3', 'valor errado');
        jest.useFakeTimers();
        delay = 5000;
        answer = 'rejeitada';
        const screen = api.getActiveOrderVisit('3');
        await jest.advanceTimersByTimeAsync(5000);
        expect(await screen).toBe('rejeitada');
    });

    it.each(['submitVisitCosts', 'approveVisitFinancial', 'rejectVisitFinancial', 'resetVisitCostsStatus'])(
        'depois de %s, a visita vem do servidor',
        async method => {
            const id = `fin-${method}`;
            delay = 0;
            answer = 'antes';
            await api.getActiveOrderVisit(id);
            await new Promise(r => setTimeout(r, 10));
            await api[method](id, '3', 'motivo');
            jest.useFakeTimers();
            delay = 5000;
            answer = 'depois';
            const screen = api.getActiveOrderVisit(id);
            await jest.advanceTimersByTimeAsync(5000);
            expect(await screen).toBe('depois');
        },
    );
});
