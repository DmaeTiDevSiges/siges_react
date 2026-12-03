// Pesquisa de unidades sem internet: opções dos filtros e lista baixadas antes.
const mockState = { online: true };

jest.mock('./offlineConfig', () => {
    const { createMemoryStore } = require('./store/memoryStore');
    const store = createMemoryStore();
    return { getOfflineStore: () => store, isOfflinePlatform: () => true, isOfflineSupported: () => true, isOnline: () => mockState.online };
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
jest.mock('../dataService', () => ({ dataService: require('./unitSearchOffline.fixture').api }));

import { installOfflineLayer } from './offlineLayer';
import { downloadUnitSearchBase } from './offlineCatalogDownload';
import { api } from './unitSearchOffline.fixture';
import { registerServerMethod, serverData } from './serverData';

installOfflineLayer(api);

describe('pesquisa de unidades sem internet', () => {
    beforeAll(async () => {
        mockState.online = true;
        await downloadUnitSearchBase();
        mockState.online = false;
    });

    it('opções dos filtros disponíveis, com as mesmas chamadas da tela', async () => {
        expect(await api.getSystemsParent()).toEqual([{ id: '1', description: 'Pluvial' }]);
        expect(await api.getSystems('1')).toEqual([{ id: '11', parentId: '1' }]);
        expect(await api.getUnitTypesParent()).toEqual([{ id: '2', description: 'EBAP' }]);
        expect(await api.getUnitTypes('2')).toEqual([{ id: '21', parentId: '2' }]);
        expect(await api.getUnitsStatuses()).toEqual([{ id: 3, description: 'Ativa' }]);
        expect(await api.getClients()).toEqual([{ id: '5', name: 'DMAE', status: 'active' }]);
    });

    it('lista completa de unidades disponível', async () => {
        expect(await api.getUnitsForSearch('all')).toEqual([{ id: 100, description_full: 'EBAP 11B' }]);
    });

    it('lista vazia (falha engolida pelo serviço) não conta como baixada', async () => {
        mockState.online = true;
        // O download lê pelo caminho registrado pela camada (serverData).
        const real = serverData(api).getUnitsForSearch;
        registerServerMethod('getUnitsForSearch', async () => []);
        await expect(downloadUnitSearchBase()).rejects.toThrow('Lista de unidades não baixada');
        registerServerMethod('getUnitsForSearch', real);
        mockState.online = false;
    });
});
