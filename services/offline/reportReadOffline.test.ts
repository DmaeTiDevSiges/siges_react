// Consultar o relatório do ativo com alterações feitas no aparelho (camada offline real).
const mockState = { online: true };
const mockUnsent = new Set<string>();

jest.mock('./offlineConfig', () => {
    const { createMemoryStore } = require('./store/memoryStore');
    const store = createMemoryStore();
    return { getOfflineStore: () => store, isOfflinePlatform: () => true, isOfflineSupported: () => true, isOnline: () => mockState.online };
});
jest.mock('./offlineSync', () => {
    const { createMemoryOutboxStorage, createOutbox } = require('./outbox');
    const outbox = createOutbox(createMemoryOutboxStorage());
    return {
        getOutbox: () => ({
            ...outbox,
            enqueue: async (op: any) => {
                if (op.ovaId) mockUnsent.add(`ova:${op.ovaId}`);
                return outbox.enqueue(op);
            },
        }),
        getOfflineSyncState: () => ({ summary: { pending: mockUnsent.size, errors: 0, total: mockUnsent.size } }),
        hasUnsentFor: () => false,
        hasUnsentForScope: (scope: string) => mockUnsent.has(scope),
        initOfflineSync: jest.fn(), startOfflineSync: jest.fn(), scheduleSync: jest.fn(), syncNow: jest.fn(),
    };
});
jest.mock('../core/supabase', () => ({ supabase: {}, readStoredSessionUserId: async () => 'uuid-1' }));
jest.mock('../core/networkService', () => ({ networkService: { subscribe: () => () => {}, isInitialized: () => false, isConnected: () => true } }));
// Compressão de imagem usa import.meta (Vite): fora destes testes.
jest.mock('../media/imageCompressionService', () => ({ compressAndGenerateVariants: jest.fn() }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: () => '' }));
jest.mock('sonner', () => ({ toast: { warning: jest.fn(), info: jest.fn(), error: jest.fn(), success: jest.fn() } }));

import { installOfflineLayer } from './offlineLayer';

/** Servidor: o relatório ainda vazio (nada do aparelho chegou). */
const server = {
    getOrderVisitAssetById: jest.fn(async (id: string) => ({ id, ovId: '70', beforeComments: '', afterComments: '' })),
    getOrderVisitAssets: jest.fn(async () => [{ id: '7', ovId: '70', beforeComments: '' }]),
    getOrderVisitAssetActivities: jest.fn(async () => [] as any[]),
    updateOrderVisitAsset: jest.fn(async () => {}),
    toggleOrderVisitAssetActivity: jest.fn(async () => {}),
};
const api: any = { ...server };
installOfflineLayer(api);

const fill = async () => {
    await api.updateOrderVisitAsset('7', { before_comments: 'Antes: vazando', after_comments: 'Depois: ok' });
    await api.toggleOrderVisitAssetActivity('7', '30', '1', true);
};
const readReport = async () => ({
    report: await api.getOrderVisitAssetById('7'),
    activities: await api.getOrderVisitAssetActivities('7'),
});

beforeEach(async () => {
    mockState.online = true;
    mockUnsent.clear();
    await readReport(); // baixado com internet
    await api.getOrderVisitAssets('70');
    mockState.online = false;
});

describe('consultar o relatório do ativo', () => {
    it('sem internet mostra o que foi informado', async () => {
        await fill();
        const { report, activities } = await readReport();
        expect(report).toMatchObject({ beforeComments: 'Antes: vazando', afterComments: 'Depois: ok' });
        expect(activities).toHaveLength(1);
    });

    it('com sinal de volta e envio pendente, mostra o que está no aparelho', async () => {
        await fill();
        mockState.online = true; // conexão voltou, fila ainda não enviada
        const { report, activities } = await readReport();
        expect(report).toMatchObject({ beforeComments: 'Antes: vazando' });
        expect(activities).toHaveLength(1);
    });

    it('sinal oscilando: a leitura com internet não apaga o que está no aparelho', async () => {
        await fill();
        mockState.online = true;
        await readReport();
        mockState.online = false;
        const { report, activities } = await readReport();
        expect(report).toMatchObject({ beforeComments: 'Antes: vazando' });
        expect(activities).toHaveLength(1);
    });

    it('a lista de ativos da visita com envio pendente também vem do aparelho', async () => {
        await fill();
        mockUnsent.add('visit:70');
        mockState.online = true;
        const [item] = await api.getOrderVisitAssets('70');
        expect(item).toMatchObject({ beforeComments: 'Antes: vazando' });
    });

    it('depois do envio volta a valer o servidor', async () => {
        await fill();
        mockState.online = true;
        mockUnsent.clear();
        server.getOrderVisitAssetById.mockResolvedValueOnce({ id: '7', ovId: '70', beforeComments: 'do servidor', afterComments: '' });
        expect((await readReport()).report.beforeComments).toBe('do servidor');
    });

    it('pendência de um ativo não congela a leitura de outro', async () => {
        await fill();
        mockState.online = true;
        server.getOrderVisitAssetById.mockResolvedValueOnce({ id: '8', ovId: '70', beforeComments: 'ativo 8', afterComments: '' });
        expect((await api.getOrderVisitAssetById('8')).beforeComments).toBe('ativo 8');
    });

    it('com envio pendente e nada guardado, busca no servidor', async () => {
        mockState.online = true;
        mockUnsent.add('ova:9');
        expect((await api.getOrderVisitAssetById('9')).id).toBe('9');
    });
});
