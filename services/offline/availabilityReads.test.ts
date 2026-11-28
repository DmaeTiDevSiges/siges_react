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
import { downloadAvailabilityBase } from './offlineCatalogDownload';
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

    it('atualização só da situação mantém as unidades', async () => {
        mockState.online = true;
        await downloadAvailabilityBase(true);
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
});
