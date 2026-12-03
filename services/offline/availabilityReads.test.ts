// Telas de unidade e disponibilidade sem internet, com a camada real.
const mockState = { online: true };
let mockOps: any[] = [];

jest.mock('./offlineConfig', () => {
    const { createMemoryStore } = require('./store/memoryStore');
    const store = createMemoryStore();
    return { getOfflineStore: () => store, isOfflinePlatform: () => true, isOfflineSupported: () => true, isOnline: () => mockState.online };
});
jest.mock('./offlineSync', () => ({
    getOutbox: () => ({ list: async () => mockOps }), getOfflineSyncState: () => ({ summary: { pending: mockOps.length, errors: 0, total: mockOps.length } }),
    hasUnsentFor: () => false, hasUnsentForScope: () => false,
    initOfflineSync: jest.fn(), startOfflineSync: jest.fn(), scheduleSync: jest.fn(), syncNow: jest.fn(),
}));
jest.mock('../core/supabase', () => ({ supabase: {}, readStoredSessionUserId: async () => 'uuid-1' }));
jest.mock('../core/networkService', () => ({ networkService: { subscribe: () => () => {}, isInitialized: () => false, isConnected: () => true } }));
jest.mock('../media/imageCompressionService', () => ({ compressAndGenerateVariants: jest.fn() }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: () => 'img' }));
jest.mock('sonner', () => ({ toast: { warning: jest.fn(), info: jest.fn(), error: jest.fn(), success: jest.fn() } }));
jest.mock('../dataService', () => ({ dataService: require('./availabilityReads.fixture').api }));

import { installOfflineLayer } from './offlineLayer';
import { downloadAvailabilityBase, syncAvailability } from './offlineCatalogDownload';
import { api, server } from './availabilityReads.fixture';

installOfflineLayer(api);

const pending = (isAvailable: boolean, status = 'pending') => ({
    method: 'submitUnitAvailability', status,
    args: [{ offlineUuid: 'u', reportedAt: '2026-11-28 10:00:00', unitAssetTagId: '8', unitId: 13, isAvailable, comments: 'campo', reportedById: '5' }],
});
const item = async () => (await api.getUnitAssetTagsItems('13', '3'))[0];

beforeEach(async () => {
    mockOps = [];
    mockState.online = true;
    await downloadAvailabilityBase();
    mockState.online = false;
});

describe('disponibilidade sem internet', () => {
    it('unidade nunca aberta: detalhe, setores, itens, formulário e motivos', async () => {
        expect(await api.getUnitById('13')).toMatchObject({ id: '13', descriptionFull: 'EBAP 10', systemParentId: '9', latitude: 1 });
        expect(await api.getUnitAssetTags('13')).toEqual([expect.objectContaining({ id: '3', progress: 100 })]);
        expect(await item()).toMatchObject({ id: '8', status: 'ready', underCascade: false });
        expect(await api.getUnitAssetTagItemById('8')).toMatchObject({ isAvailable: true, client_name: 'DMAE', unit_latitude: 1 });
        expect(await api.getUnitAssetTagCascadeInfo('8')).toEqual({ underCascade: false, cascadeRootName: null });
        expect(await api.getAssetsUnavailableReasons()).toEqual([{ id: 2, description: 'Queimado' }]);
        expect(await api.getMovedAssetsByUnitAssetTagId('8')).toEqual([]);
        expect(await api.getUnits('all')).toEqual([expect.objectContaining({ id: '13', description: 'EBAP 10' })]);
    });

    it('informe na fila aparece nas telas, inclusive depois de novo download', async () => {
        mockOps = [pending(false)];
        expect(await item()).toMatchObject({ status: 'not_ready', subtitle: 'campo' });
        mockState.online = true;
        await downloadAvailabilityBase();
        expect(await item()).toMatchObject({ status: 'not_ready' });
        expect(server.getUnitAssetTagsItems).not.toHaveBeenCalled();
    });

    it('informe recusado não altera a tela', async () => {
        mockOps = [pending(false, 'conflict')];
        expect(await item()).toMatchObject({ status: 'ready' });
    });

    it('com internet e sem pendência, vale o servidor', async () => {
        mockState.online = true;
        await api.getUnitAssetTagsItems('13', '3');
        expect(server.getUnitAssetTagsItems).toHaveBeenCalledWith('13', '3');
    });

    /** Servidor com o setor da unidade 13 indisponível (a base baixada diz disponível). */
    const serverNowUnavailable = async () => {
        const status = await server.getUnitAvailabilityStatus();
        const changed = { last_is_available: false, last_asset_available_rate: 0 };
        server.getUnitAvailabilityStatus.mockClear();
        server.getUnitAvailabilityStatus.mockResolvedValue({
            ...status, tagViews: status.tagViews.map((v: any) => ({ ...v, ...changed })), nodes: status.nodes.map((n: any) => ({ ...n, ...changed })),
        });
        return () => server.getUnitAvailabilityStatus.mockImplementation(async () => status);
    };
    const settle = () => new Promise(r => setTimeout(r, 10));

    it('com internet, abrir a unidade atualiza a cópia do aparelho', async () => {
        const restore = await serverNowUnavailable();
        mockState.online = true;
        await api.getUnitAssetTags('13');
        await settle();
        expect(server.getUnitAvailabilityStatus).toHaveBeenCalledWith('13');
        mockState.online = false;
        expect(await api.getUnitAssetTags('13')).toEqual([expect.objectContaining({ progress: 0 })]);
        restore();
    });

    it('resposta vazia ao atualizar a unidade não apaga a cópia', async () => {
        server.getUnitAvailabilityStatus.mockResolvedValueOnce({ tagViews: [], nodes: [], links: [] });
        mockState.online = true;
        await api.getUnitAssetTagsItems('13', '3');
        await settle();
        mockState.online = false;
        expect(await item()).toMatchObject({ id: '8' });
    });

    it('atualização só da situação mantém as unidades', async () => {
        mockState.online = true;
        jest.useFakeTimers({ now: Date.now() + 31 * 60 * 1000 });
        await downloadAvailabilityBase(true);
        jest.useRealTimers();
        mockState.online = false;
        expect(await api.getUnitById('13')).toMatchObject({ id: '13' });
    });

    it('download vazio não substitui a base guardada', async () => {
        mockState.online = true;
        server.getUnitAvailabilityBase.mockResolvedValueOnce({ units: [], tagViews: [], nodes: [], links: [], reasons: [], companies: [], users: [] });
        await expect(downloadAvailabilityBase()).rejects.toThrow('Dados de disponibilidade não baixados');
        mockState.online = false;
        expect(await item()).toMatchObject({ id: '8' });
    });

    it('lista de unidades respeita situação, busca e clientes', async () => {
        server.getUnitAvailabilityBase.mockResolvedValueOnce({
            ...(await server.getUnitAvailabilityStatus()), reasons: [], companies: [], users: [],
            units: [
                { id: 1, description_full: 'EBAP Ativa', is_available: true, clients_ids: [4] },
                { id: 2, description_full: 'EBAP Inativa', is_available: false, clients_ids: [4] },
                { id: 3, description_full: 'ETA Outra', is_available: true, clients_ids: [9] },
            ],
        } as any);
        mockState.online = true;
        await downloadAvailabilityBase();
        mockState.online = false;
        const ids = async (...args: unknown[]) => (await api.getUnits(...args)).map((u: any) => u.id);
        expect(await ids('active')).toEqual(['1', '3']);
        expect(await ids('all')).toEqual(['1', '2', '3']);
        expect(await ids('all', '', [4])).toEqual(['1', '2']);
        expect(await ids('all', 'eta')).toEqual(['3']);
        expect(await ids('all', '', [])).toEqual([]);
    });

    it('situação dos setores baixada há pouco não é baixada de novo', async () => {
        server.getUnitAvailabilityStatus.mockClear();
        mockState.online = true;
        await downloadAvailabilityBase(true);
        expect(server.getUnitAvailabilityStatus).not.toHaveBeenCalled();
        jest.useFakeTimers({ now: Date.now() + 31 * 60 * 1000 });
        await downloadAvailabilityBase(true);
        jest.useRealTimers();
        expect(server.getUnitAvailabilityStatus).toHaveBeenCalledTimes(1);
    });
});

describe('download da disponibilidade por versão', () => {
    const original = server.getUnitAvailabilityStatus.getMockImplementation()!;
    const versions = (unit: string) => ({ supported: true, groups: { disp_cadastros: { '0': '1' }, disp_unidade: { '13': unit } } });
    const saved = () => ({ availabilityAt: Date.now(), availabilityVersions: { cadastros: '1', units: { '13': '1' } as Record<string, string> } });

    beforeEach(() => {
        mockState.online = true;
        server.getUnitAvailabilityStatus.mockReset().mockImplementation(original);
        server.getUnitAvailabilityBase.mockClear();
        server.getOfflineDataVersions.mockReset().mockResolvedValue(versions('2'));
    });

    it('sem mudança não baixa nada', async () => {
        server.getOfflineDataVersions.mockResolvedValue(versions('1'));
        await syncAvailability(saved(), true);
        expect(server.getUnitAvailabilityBase).not.toHaveBeenCalled();
        expect(server.getUnitAvailabilityStatus).not.toHaveBeenCalled();
    });

    it('unidade alterada: baixa só ela', async () => {
        const state = saved();
        await syncAvailability(state, false);
        expect(server.getUnitAvailabilityStatus.mock.calls).toEqual([['13']]);
        expect(state.availabilityVersions.units['13']).toBe('2');
        expect(server.getUnitAvailabilityBase).not.toHaveBeenCalled();
    });

    it('guarda a versão lida antes do download', async () => {
        const state = saved();
        server.getUnitAvailabilityStatus.mockImplementation(async (...args: any[]) => {
            server.getOfflineDataVersions.mockResolvedValue(versions('3'));
            return (original as any)(...args);
        });
        await syncAvailability(state, false);
        expect(state.availabilityVersions.units['13']).toBe('2');
    });

    it('falha na unidade não grava a versão', async () => {
        const state = saved();
        server.getUnitAvailabilityStatus.mockRejectedValue(new Error('falhou'));
        await expect(syncAvailability(state, false)).rejects.toThrow();
        expect(state.availabilityVersions.units['13']).toBe('1');
    });

    it('unidade sem resposta cai na situação completa', async () => {
        const state = saved();
        server.getUnitAvailabilityStatus.mockImplementation(async (...args: any[]) =>
            args[0] === '13' ? { tagViews: [], nodes: [], links: [] } : (original as any)());
        await syncAvailability(state, false);
        expect(server.getUnitAvailabilityStatus.mock.calls.some((c: any[]) => c[0] === undefined)).toBe(true);
        expect(state.availabilityVersions.units['13']).toBe('2');
    });

    it('sem a migration mantém o prazo de 6 h', async () => {
        server.getOfflineDataVersions.mockResolvedValue({ supported: false, groups: {} });
        const state: Parameters<typeof syncAvailability>[0] = { availabilityAt: Date.now() - 6 * 60 * 60 * 1000 };
        await syncAvailability(state, false);
        expect(server.getUnitAvailabilityBase).toHaveBeenCalled();
        expect(state.availabilityVersions).toBeUndefined();
    });
});
