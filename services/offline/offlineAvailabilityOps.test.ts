// Fila do informe de disponibilidade (camada offline e motor de envio reais).
const mockState = { online: true };
let mockOutbox: any;
const mockFiles: string[] = [];

jest.mock('./offlineConfig', () => {
    const { createMemoryStore } = require('./store/memoryStore');
    const store = createMemoryStore();
    return { getOfflineStore: () => store, isOfflinePlatform: () => true, isOfflineSupported: () => true, isOnline: () => mockState.online };
});
jest.mock('./offlineSync', () => ({
    getOutbox: () => mockOutbox, getOfflineSyncState: () => ({ summary: { pending: 0, errors: 0, total: 0 } }),
    hasUnsentFor: () => false, hasUnsentForScope: () => false,
    initOfflineSync: jest.fn(), startOfflineSync: jest.fn(), scheduleSync: jest.fn(), syncNow: jest.fn(),
}));
jest.mock('./offlineFiles', () => ({
    compressForOffline: async (b: unknown) => ({ blob: b, ext: 'webp' }),
    saveOfflineFile: async (name: string) => { mockFiles.push(name); return { ref: { __offlineFile: true, name, mime: 'image/webp', as: 'file' } }; },
    deleteOfflineFile: jest.fn(), initOfflineFiles: async () => {}, isOfflineFileRef: (v: any) => !!v?.__offlineFile,
    loadOfflineFile: jest.fn(), markOfflineFileUploaded: jest.fn(), dataUrlToBlob: jest.fn(), extForMime: () => 'webp',
}));
jest.mock('../core/supabase', () => ({ supabase: {}, readStoredSessionUserId: async () => 'uuid-1' }));
jest.mock('../core/networkService', () => ({ networkService: { subscribe: () => () => {}, isInitialized: () => false, isConnected: () => true } }));
jest.mock('../media/imageCompressionService', () => ({ compressAndGenerateVariants: jest.fn() }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: () => 'img' }));
jest.mock('sonner', () => ({ toast: { warning: jest.fn(), info: jest.fn(), error: jest.fn(), success: jest.fn() } }));
const mockStatus = jest.fn();
jest.mock('../dataService', () => ({ dataService: {} }));

import { installOfflineLayer } from './offlineLayer';
import { OFFLINE_OPS, opEntityKey } from './offlineOps';
import { createMemoryOutboxStorage, createOutbox } from './outbox';
import { runSync, type SyncDeps } from './syncEngine';
import { readAvailabilityBase, saveAvailabilityBase } from './availabilityStore';
import { opLabel } from './pendingOps';
import { toast } from 'sonner';

const online = jest.fn(async () => ({ id: 1, applied: true }));
const api: any = { submitUnitAvailability: online, getUnitAvailabilityStatus: mockStatus };
installOfflineLayer(api);

const report = (uuid: string, unitId = 13) => ({
    offlineUuid: uuid, reportedAt: '2026-11-28 10:00:00', unitAssetTagId: '8', unitId, isAvailable: false, reportedById: '5',
});
const ops = () => mockOutbox.list();
const sync = (execute: SyncDeps['execute']) => runSync({
    outbox: mockOutbox, isOnline: () => true, sessionUserUuid: async () => 'uuid-1', execute, checkLock: async () => 'ok',
    failureCount: () => 0, classifyError: e => ((e as any).code === 'SG409' ? 'conflict' : 'error'),
    entityKey: op => opEntityKey(op.method, op.args),
    releasesOnConflict: op => !!OFFLINE_OPS[op.method]?.releasesOnConflict,
});

beforeEach(() => { mockOutbox = createOutbox(createMemoryOutboxStorage()); mockState.online = false; mockFiles.length = 0; online.mockClear(); mockStatus.mockReset().mockRejectedValue(new Error('sem resposta')); });

describe('informe de disponibilidade na fila', () => {
    it('sem internet: guarda com o mesmo identificador e horário, marca como da fila e troca a foto por referência', async () => {
        await expect(api.submitUnitAvailability(report('u1'), {} as Blob)).resolves.toEqual({ id: 0, applied: false, queued: true });
        const [op] = await ops();
        expect(op.args[0]).toMatchObject({ offlineUuid: 'u1', reportedAt: '2026-11-28 10:00:00', queued: true });
        expect(op.args[1]).toMatchObject({ __offlineFile: true, name: mockFiles[0] });
        expect(online).not.toHaveBeenCalled();
        expect(opLabel(op.method)).toBe('Disponibilidade do setor');
    });

    it('sem foto', async () => {
        await api.submitUnitAvailability(report('u1'), null);
        expect((await ops())[0].args[1]).toBeNull();
    });

    it('com internet vai direto; se a rede cai, vai para a fila com o mesmo identificador', async () => {
        mockState.online = true;
        await api.submitUnitAvailability(report('u2'), null);
        expect(online).toHaveBeenCalledTimes(1);
        online.mockRejectedValueOnce(new Error('Failed to fetch'));
        await expect(api.submitUnitAvailability(report('u3'), null)).resolves.toMatchObject({ queued: true });
        expect((await ops())[0].args[0]).toMatchObject({ offlineUuid: 'u3', queued: true });
    });

    it('três informes saem na ordem; erro segura os da mesma unidade e libera outra', async () => {
        for (const [uuid, unit] of [['a', 13], ['b', 13], ['c', 14]] as const) await api.submitUnitAvailability(report(uuid, unit), null);
        const sent: string[] = [];
        await sync(async op => { const id = (op.args[0] as any).offlineUuid; sent.push(id); if (id === 'a') throw new Error('x'); });
        expect(sent).toEqual(['a', 'c']);
        expect((await ops()).map((o: any) => (o.args[0] as any).offlineUuid)).toEqual(['a', 'b']);
    });

    it('bloqueio pelo setor pai vira "recusada"', async () => {
        await api.submitUnitAvailability(report('a'), null);
        await sync(async () => { throw Object.assign(new Error('cascata'), { code: 'SG409' }); });
        expect((await ops())[0].status).toBe('conflict');
    });

    it('depois de enviado, a base do aparelho passa a refletir o informe', async () => {
        await saveAvailabilityBase({
            units: [], tagViews: [], links: [], reasons: [], companies: [], users: [],
            nodes: [{ id: 8, unit_id: 13, is_active: true, last_is_available: true, last_reported_at: '2026-11-28 08:00:00' }],
        });
        await OFFLINE_OPS.submitUnitAvailability.afterSync!([report('a'), null], { unlockOva: async () => {}, result: { id: 1, applied: true } });
        expect((await readAvailabilityBase())!.nodes[0].last_is_available).toBe(false);
    });

    const savedBase = () => saveAvailabilityBase({
        units: [], tagViews: [], links: [], reasons: [], companies: [], users: [],
        nodes: [{ id: 8, unit_id: 13, is_active: true, last_is_available: true, last_reported_at: '2026-11-28 08:00:00' }],
    });

    it('informe que ficou só no histórico avisa o técnico e não altera a base', async () => {
        await savedBase();
        await OFFLINE_OPS.submitUnitAvailability.afterSync!([report('a'), null], { unlockOva: async () => {}, result: { id: 1, applied: false } });
        expect((await readAvailabilityBase())!.nodes[0].last_is_available).toBe(true);
        expect(toast.info).toHaveBeenCalledWith('Um informe de disponibilidade ficou só no histórico: já havia um informe mais recente.', { duration: 8000 });
    });

    it('informe enviado com internet atualiza a base do aparelho', async () => {
        await savedBase();
        mockState.online = true;
        await api.submitUnitAvailability(report('online'), null);
        await new Promise(r => setTimeout(r, 10));
        expect((await readAvailabilityBase())!.nodes[0].last_is_available).toBe(false);
    });

    it('depois de enviado, vale a situação que o servidor devolve para a unidade', async () => {
        await savedBase();
        mockState.online = true;
        mockStatus.mockResolvedValue({
            tagViews: [], links: [],
            nodes: [{ id: 8, unit_id: 13, is_active: true, last_is_available: false, last_asset_available_rate: 0.5 }],
        });
        await OFFLINE_OPS.submitUnitAvailability.afterSync!([report('a'), null], { unlockOva: async () => {}, result: { id: 1, applied: true } });
        expect(mockStatus).toHaveBeenCalledWith('13');
        expect((await readAvailabilityBase())!.nodes[0].last_asset_available_rate).toBe(0.5);
    });

    it('recusado não segura os informes seguintes da unidade', async () => {
        await api.submitUnitAvailability(report('a'), null);
        await api.submitUnitAvailability(report('b'), null);
        const sent: string[] = [];
        const execute: SyncDeps['execute'] = async op => {
            const id = (op.args[0] as any).offlineUuid; sent.push(id);
            if (id === 'a') throw Object.assign(new Error('cascata'), { code: 'SG409' });
        };
        await sync(execute);
        await api.submitUnitAvailability(report('c'), null);
        await sync(execute);
        expect(sent).toEqual(['a', 'b', 'c']);
        expect((await ops()).map((o: any) => o.status)).toEqual(['conflict']);
    });
});
