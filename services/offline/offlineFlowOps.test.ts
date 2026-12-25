// F4 — inclusões e fluxo offline.
const insertCalls: any[] = [];
let insertResponses: any[] = [];
const selectCalls: any[] = [];
let selectResponses: any[] = [];
jest.mock('../core/supabase', () => ({
    supabase: {
        from: () => ({
            insert: async (row: any) => {
                insertCalls.push(row);
                return insertResponses.shift() ?? { error: null };
            },
            select: () => ({
                eq: (column: string, value: string) => ({
                    single: async () => selectResponses.shift() ?? { data: null, error: null },
                    maybeSingle: async () => {
                        selectCalls.push([column, value]);
                        return selectResponses.shift() ?? { data: null, error: null };
                    },
                }),
            }),
        }),
    },
}));

import { OFFLINE_FLOW_OPS, isTmpId, validateCloseVisitLocal, validateReportVisitLocal } from './offlineFlowOps';
import { OFFLINE_OPS, setOfflineOpsStore, type OfflineOpContext } from './offlineOps';
import { createMemoryStore } from './store/memoryStore';
import { OFFLINE_COLLECTIONS } from './store/offlineStore';
import { cacheKey, readCached, registerReadKey, resetReadIndex } from './readCache';
import { createMemoryOutboxStorage, createOutbox } from './outbox';
import { runSync, type SyncDeps } from './syncEngine';
import { networkFailureCount, resetNetworkFailures } from './networkFailures';
import { filterMaterials, filterVehicles, searchMaterialsOffline, searchVehiclesOffline } from './offlineCatalog';
import { __resetOfflineUuidColumn, findIdByOfflineUuid, insertWithOfflineUuid } from '../core/offlineUuidInsert';
import { offlineUuidOf } from './offlineUuid';
jest.mock('../users/usersService', () => ({ usersService: {} }));
jest.mock('../media/r2Service', () => ({ r2Service: {} }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: jest.fn() }));
jest.mock('../orders/ordersService', () => ({ ordersService: {} }));
jest.mock('../orders/vehicleRentalService', () => ({ vehicleRentalService: {} }));
import { materialsService } from '../materials/materialsService';
import { visitsService } from '../orders/visitsService';

type Store = ReturnType<typeof createMemoryStore>;
const put = async (store: Store, method: string, args: unknown[], value: unknown) => {
    await store.put(OFFLINE_COLLECTIONS.reads, cacheKey(method, args), { value, savedAt: 1 });
    await registerReadKey(store, method, args);
};
const read = async (store: Store, method: string, args: unknown[]) => (await readCached<any>(store, method, args))?.value;
const ctxOf = (store: Store): OfflineOpContext => ({ store, now: () => 0, tempId: () => 'tmp:x' });

beforeEach(() => {
    resetReadIndex();
    resetNetworkFailures();
    insertCalls.length = 0;
    insertResponses = [];
    selectCalls.length = 0;
    selectResponses = [];
    __resetOfflineUuidColumn();
});

describe('incluir/remover material offline', () => {
    it('inclui com id temporário e descrição do catálogo baixado', async () => {
        const store = createMemoryStore();
        await store.put(OFFLINE_COLLECTIONS.catalog, 'materials:3', [{ id: '88', code: 'TB50', description: 'Tubo PVC 50mm', unit: 'm' }]);
        await put(store, 'getOrderVisitAssetMaterials', ['7'], []);
        const args = await OFFLINE_FLOW_OPS.addMaterialToAsset.prepareArgs!(['7', '88', 1, 12.5, '1']);
        await OFFLINE_FLOW_OPS.addMaterialToAsset.applyLocal(ctxOf(store), args);
        const [item] = await read(store, 'getOrderVisitAssetMaterials', ['7']);
        expect(isTmpId(item.id)).toBe(true);
        expect(item.id).toBe(`tmp:${args[5].offlineUuid}`);
        expect(item).toMatchObject({ materialDescription: 'Tubo PVC 50mm', materialUnit: 'm', amount: 1, valueTotal: 12.5 });
        expect(item).toMatchObject({ stockPendingQty: 0, isPriceManual: false });
    });

    it('lista nunca baixada: cria a lista com o item novo', async () => {
        const store = createMemoryStore();
        const args = await OFFLINE_FLOW_OPS.addMaterialToAsset.prepareArgs!(['9', '88', 2, 1, '1']);
        await OFFLINE_FLOW_OPS.addMaterialToAsset.applyLocal(ctxOf(store), args);
        expect(await read(store, 'getOrderVisitAssetMaterials', ['9'])).toHaveLength(1);
    });

    it('alterar/remover o temporário usam a chave do insert (mesma ordem na fila)', async () => {
        const args = await OFFLINE_FLOW_OPS.addMaterialToAsset.prepareArgs!(['7', '88', 1, 1, '1']);
        const tmp = `tmp:${args[5].offlineUuid}`;
        const key = OFFLINE_FLOW_OPS.addMaterialToAsset.entityKey(args);
        expect(OFFLINE_OPS.updateMaterialInAsset.entityKey([tmp, { amount: 3 }])).toBe(key);
        expect(OFFLINE_FLOW_OPS.removeMaterialFromAsset.entityKey([tmp, '1'])).toBe(key);
        expect(OFFLINE_OPS.updateMaterialInAsset.tmpIdTable).toBe('orders_visits_assets_materials');
    });

    it('remover antes de subir anula insert + alterações e não vai ao servidor', async () => {
        const outbox = createOutbox(createMemoryOutboxStorage());
        const add = await OFFLINE_FLOW_OPS.addMaterialToAsset.prepareArgs!(['7', '88', 1, 1, '1']);
        const tmp = `tmp:${add[5].offlineUuid}`;
        await outbox.enqueue({ method: 'addMaterialToAsset', args: add, userUuid: 'u' });
        await outbox.enqueue({ method: 'updateMaterialInAsset', args: [tmp, { amount: 4 }], userUuid: 'u' });
        await outbox.enqueue({ method: 'updateVehicleKm', args: ['1', 5], userUuid: 'u' });

        const spec = OFFLINE_FLOW_OPS.removeMaterialFromAsset;
        const cancelled = await outbox.removeWhere(op => spec.cancelsPending!([tmp, '1'], op));
        expect(cancelled.map(c => c.method)).toEqual(['addMaterialToAsset', 'updateMaterialInAsset']);
        expect((spec.skipIfCancelled as Function)(cancelled)).toBe(true);
        expect((await outbox.list()).map(o => o.method)).toEqual(['updateVehicleKm']);
    });

    it('remover item que já subiu (só a alteração pendente) ainda vai ao servidor', () => {
        const spec = OFFLINE_FLOW_OPS.removeMaterialFromAsset;
        expect((spec.skipIfCancelled as Function)([{ method: 'updateMaterialInAsset', args: [] }])).toBe(false);
        expect(spec.cancelsPending!(['12', '1'], { method: 'updateMaterialInAsset', args: ['12'] })).toBe(false); // id real: não anula
    });

    it('remover material com id real marca isDeleted (igual ao servidor)', async () => {
        const store = createMemoryStore();
        await put(store, 'getOrderVisitAssetMaterials', ['7'], [{ id: '12' }, { id: '13' }]);
        await OFFLINE_FLOW_OPS.removeMaterialFromAsset.applyLocal(ctxOf(store), ['12', '1']);
        expect(await read(store, 'getOrderVisitAssetMaterials', ['7'])).toEqual([{ id: '12', isDeleted: true }, { id: '13' }]);
    });
});

describe('incluir/remover serviço offline', () => {
    it('usa o serviço do contrato em cache (valor, desconto, descrição)', async () => {
        const store = createMemoryStore();
        await put(store, 'getContractServices', ['10'], [{ id: '5', serviceId: '50', valueUnit: 100, discount: 1, serviceDescription: 'Limpeza' }]);
        await put(store, 'getOrderVisitServices', ['500'], []);
        const args = await OFFLINE_FLOW_OPS.addServiceToOrderVisit.prepareArgs!(['500', '5', '1']);
        expect(args[3]).toBe(1); // amount padrão
        await OFFLINE_FLOW_OPS.addServiceToOrderVisit.applyLocal(ctxOf(store), args);
        const [svc] = await read(store, 'getOrderVisitServices', ['500']);
        expect(svc).toMatchObject({ serviceId: '50', valueTotal: 100, serviceDescription: 'Limpeza', ovId: '500' });
        await OFFLINE_FLOW_OPS.removeServiceFromOrderVisit.applyLocal(ctxOf(store), [svc.id]);
        expect(await read(store, 'getOrderVisitServices', ['500'])).toEqual([]);
    });
});

describe('Relatar ativo / Relatar visita / Encerrar', () => {
    it('relatar ativo: processing 2, hora do aparelho, contador da visita', async () => {
        const store = createMemoryStore();
        setOfflineOpsStore(store);
        await put(store, 'getOrderVisitAssetById', ['7'], { id: '7', ovId: '500', processingId: 4 });
        await put(store, 'getActiveOrderVisit', ['500'], { id: '500', ovAssetsReportedAmount: 1, ovAssetsDisapprovedAmount: 1 });
        const args = await OFFLINE_FLOW_OPS.reportedOrderVisitAsset.prepareArgs!(['7', '1']);
        expect(args[2].reportedAt).toBeTruthy();
        await OFFLINE_FLOW_OPS.reportedOrderVisitAsset.applyLocal(ctxOf(store), args);
        expect(await read(store, 'getOrderVisitAssetById', ['7'])).toMatchObject({ processingId: 2, reportedUserId: '1' });
        expect(await read(store, 'getActiveOrderVisit', ['500'])).toMatchObject({ ovAssetsReportedAmount: 2, ovAssetsDisapprovedAmount: 0 });
        expect(OFFLINE_FLOW_OPS.reportedOrderVisitAsset.barrier).toBe('ova');
    });

    it('relatar visita: valida com o cache (todos os ativos relatados)', async () => {
        const store = createMemoryStore();
        await put(store, 'getActiveOrderVisit', ['500'], { id: '500', ovProcessingId: 1 });
        await put(store, 'getOrderVisitAssets', ['500'], [{ id: '7', processingId: 2 }, { id: '8', processingId: 1 }]);
        await expect(validateReportVisitLocal(store, '500')).rejects.toThrow('Todos os ativos devem estar reportados');
        await put(store, 'getOrderVisitAssets', ['500'], [{ id: '7', processingId: 2 }, { id: '8', processingId: 2 }]);
        await expect(validateReportVisitLocal(store, '500')).resolves.toBeUndefined();
    });

    it('encerrar: valida km com o cache; ociosidade não conta', async () => {
        const store = createMemoryStore();
        await put(store, 'getOrderVisitVehicles', ['500'], [
            { id: '1', costType: 'odometer', recorderStart: 100, recorderEnd: 90 },
            { id: '2', costType: 'idle' },
        ]);
        await expect(validateCloseVisitLocal(store, '500')).rejects.toThrow('Km Inicial >= Km Final');
        await put(store, 'getOrderVisitVehicles', ['500'], [{ id: '1', costType: 'odometer', recorderStart: 100, recorderEnd: 150 }, { id: '2', costType: 'idle' }]);
        await expect(validateCloseVisitLocal(store, '500')).resolves.toBeUndefined();
    });

    it('encerrar: id da operação + hora do aparelho; visita e perfil atualizados', async () => {
        const store = createMemoryStore();
        setOfflineOpsStore(store);
        await put(store, 'getActiveOrderVisit', ['500'], { id: '500', ovStatusId: 1 });
        await store.put(OFFLINE_COLLECTIONS.profile, 'uuid-1', { uuid: 'uuid-1', isOvInProgress: true, ovIdInProgress: '500' });
        const args = await OFFLINE_FLOW_OPS.closeOrderVisit.prepareArgs!(['500', '100', 8, 'Concluída', null, 1, 100, { uuid: 'uuid-1' }]);
        expect(args[9].clientOpId).toMatch(/^[0-9a-f-]{36}$/);
        expect(args[9].clientEndedAt).toMatch(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/);
        await OFFLINE_FLOW_OPS.closeOrderVisit.applyLocal(ctxOf(store), args);
        expect(await read(store, 'getActiveOrderVisit', ['500'])).toMatchObject({ ovStatusId: 2, ovOStatusId: 8 });
        expect(await store.get(OFFLINE_COLLECTIONS.profile, 'uuid-1')).toMatchObject({ isOvInProgress: false, isAvailable: true });
        expect(OFFLINE_FLOW_OPS.closeOrderVisit.barrier).toBe('visit');
    });

    /**
     * Meu Painel. Cenário do usuário: Autorizadas 1, Suspensas 1, Agendadas 1 (OS 100 é a da visita,
     * na situação `origin`). Iniciar a visita já tira a OS 100 dos cards (Em Andamento = 5), como o servidor.
     */
    const painelSetup = async (origin: 3 | 6, closeAs: number) => {
        const store = createMemoryStore();
        setOfflineOpsStore(store);
        await put(store, 'getActiveOrderVisit', ['500'], { id: '500', oId: '100', ovStatusId: 1, ovProcessingId: 1 });
        await put(store, 'getVisitsByLeader', ['1'], [{ id: '500', oId: '100', ovStatusId: 1, ovProcessingId: 1 }]);
        const others = origin === 3
            ? [{ id: '102', statusId: 6 }, { id: '103', statusId: 4 }]
            : [{ id: '101', statusId: 3 }, { id: '103', statusId: 4 }];
        await put(store, 'getOrdersByLeader', ['1'], [{ id: '100', statusId: 5, statusDescription: 'Em Andamento' }, ...others]);
        const args = await OFFLINE_FLOW_OPS.closeOrderVisit.prepareArgs!(['500', '100', closeAs, 'Situação', null, 1, 50, { id: '1' }]);
        await OFFLINE_FLOW_OPS.closeOrderVisit.applyLocal(ctxOf(store), args);
        return store;
    };
    /** Contadores como o Meu Painel calcula (Autorizadas 3, Agendadas 4, Suspensas 6). */
    const cards = async (store: Store) => {
        const orders: any[] = await read(store, 'getOrdersByLeader', ['1']);
        const count = (status: number) => orders.filter(o => o.statusId === status).length;
        return { autorizadas: count(3), suspensas: count(6), agendadas: count(4) };
    };
    const report = (store: Store) => OFFLINE_FLOW_OPS.reportOrderVisit.applyLocal(ctxOf(store), ['500', '1', { reportedAt: 'x' }]);

    it('Meu Painel: encerrar mantém a visita em rascunho e não muda nenhum card', async () => {
        const store = await painelSetup(3, 6);
        expect(await read(store, 'getVisitsByLeader', ['1'])).toEqual([
            expect.objectContaining({ id: '500', ovStatusId: 2, ovProcessingId: 1, ovOStatusId: 6 }),
        ]);
        // Autorizada iniciada: Autorizadas já caiu para 0 no início; encerrar não mexe.
        expect(await cards(store)).toEqual({ autorizadas: 0, suspensas: 1, agendadas: 1 });
    });

    it('Meu Painel: OS Autorizada reportada como Suspensa → Suspensas +1 (Autorizadas 1→0, Suspensas 1→2)', async () => {
        const store = await painelSetup(3, 6);
        await report(store);
        expect(await read(store, 'getVisitsByLeader', ['1'])).toEqual([expect.objectContaining({ id: '500', ovProcessingId: 2 })]);
        expect(await cards(store)).toEqual({ autorizadas: 0, suspensas: 2, agendadas: 1 });
    });

    it('Meu Painel: OS Suspensa reportada como Suspensa → volta ao que era (Suspensas 1→1)', async () => {
        const store = await painelSetup(6, 6);
        expect(await cards(store)).toEqual({ autorizadas: 1, suspensas: 0, agendadas: 1 }); // caiu ao iniciar
        await report(store);
        expect(await cards(store)).toEqual({ autorizadas: 1, suspensas: 1, agendadas: 1 });
    });

    it('Meu Painel: reportada como Concluída → a OS fica fora do card em que estava (−1)', async () => {
        const fromAuthorized = await painelSetup(3, 8);
        await report(fromAuthorized);
        expect(await cards(fromAuthorized)).toEqual({ autorizadas: 0, suspensas: 1, agendadas: 1 });

        const fromSuspended = await painelSetup(6, 8);
        await report(fromSuspended);
        expect(await cards(fromSuspended)).toEqual({ autorizadas: 1, suspensas: 0, agendadas: 1 });
        expect((await read(fromSuspended, 'getOrdersByLeader', ['1'])).find((o: any) => o.id === '100'))
            .toMatchObject({ statusId: 8, statusDescription: 'Situação' });
    });
});

describe('barreiras no envio', () => {
    const deps = (outbox: ReturnType<typeof createOutbox>, fail: (m: string) => boolean, sent: string[]): SyncDeps => ({
        outbox,
        isOnline: () => true,
        sessionUserUuid: async () => 'u',
        execute: async op => {
            if (fail(op.method)) throw new Error('falhou');
            sent.push(op.method);
        },
        checkLock: async () => 'ok',
        failureCount: networkFailureCount,
        classifyError: () => 'error',
        barrier: op => OFFLINE_FLOW_OPS[op.method]?.barrier,
    });

    it('encerrar espera: alteração da visita com erro segura o encerramento', async () => {
        const outbox = createOutbox(createMemoryOutboxStorage());
        await outbox.enqueue({ method: 'updateVehicleKm', args: ['1', 5], userUuid: 'u', visitId: '500' });
        await outbox.enqueue({ method: 'updateVehicleKm', args: ['2', 5], userUuid: 'u', visitId: '600' });
        await outbox.enqueue({ method: 'closeOrderVisit', args: ['500'], userUuid: 'u', visitId: '500' });
        await outbox.enqueue({ method: 'closeOrderVisit', args: ['600'], userUuid: 'u', visitId: '600' });
        const sent: string[] = [];
        let first = true;
        const r = await runSync(deps(outbox, m => m === 'updateVehicleKm' && (first ? !(first = false) : false), sent));
        // A 1ª alteração (visita 500) falhou → encerrar a 500 espera; a 600 encerra.
        expect(r).toMatchObject({ errors: 1, heldBack: 1 });
        expect(sent).toEqual(['updateVehicleKm', 'closeOrderVisit']);
        const left = await outbox.list();
        expect(left.map(o => [o.method, o.visitId, o.status])).toEqual([
            ['updateVehicleKm', '500', 'error'],
            ['closeOrderVisit', '500', 'pending'],
        ]);
    });

    it('relatar ativo espera as alterações do ativo; outro ativo segue', async () => {
        const outbox = createOutbox(createMemoryOutboxStorage());
        await outbox.enqueue({ method: 'updateOrderVisitAsset', args: ['7', {}], userUuid: 'u', ovaId: '7', visitId: '500' });
        await outbox.enqueue({ method: 'reportedOrderVisitAsset', args: ['7', '1'], userUuid: 'u', ovaId: '7', visitId: '500' });
        await outbox.enqueue({ method: 'reportedOrderVisitAsset', args: ['8', '1'], userUuid: 'u', ovaId: '8', visitId: '500' });
        const sent: string[] = [];
        await runSync(deps(outbox, m => m === 'updateOrderVisitAsset', sent));
        expect(sent).toEqual(['reportedOrderVisitAsset']);
        expect((await outbox.list()).map(o => o.ovaId)).toEqual(['7', '7']);
    });

    it('tudo certo: envia na ordem e encerra por último', async () => {
        const outbox = createOutbox(createMemoryOutboxStorage());
        await outbox.enqueue({ method: 'updateOrderVisitAsset', args: ['7', {}], userUuid: 'u', ovaId: '7', visitId: '500' });
        await outbox.enqueue({ method: 'reportedOrderVisitAsset', args: ['7', '1'], userUuid: 'u', ovaId: '7', visitId: '500' });
        await outbox.enqueue({ method: 'closeOrderVisit', args: ['500'], userUuid: 'u', visitId: '500' });
        await outbox.enqueue({ method: 'reportOrderVisit', args: ['500', '1'], userUuid: 'u', visitId: '500' });
        const sent: string[] = [];
        await runSync(deps(outbox, () => false, sent));
        expect(sent).toEqual(['updateOrderVisitAsset', 'reportedOrderVisitAsset', 'closeOrderVisit', 'reportOrderVisit']);
        expect((await outbox.summary()).total).toBe(0);
    });
});

describe('catálogo de materiais offline', () => {
    const catalog = [
        { id: '1', code: 'TB50', description: 'Tubo PVC PBA DN 50MM' },
        { id: '2', code: 'TS50', description: 'Tubo de PVC Soldavel DN: 50 mm' },
        { id: '3', code: 'CB25', description: 'Cabo flexível 2,5mm' },
    ];
    it('mesmas regras da busca online (termos em qualquer ordem, "50mm" acha "50 mm")', () => {
        expect(filterMaterials(catalog, 'pvc 50mm').map(m => m.id)).toEqual(['1', '2']);
        expect(filterMaterials(catalog, 'cabo').map(m => m.id)).toEqual(['3']);
        expect(filterMaterials(catalog, '').map(m => m.id)).toEqual(['1', '2', '3']);
    });
    it('busca pelo fornecedor e pagina', async () => {
        const store = createMemoryStore();
        await store.put(OFFLINE_COLLECTIONS.catalog, 'materials:3', catalog);
        expect((await searchMaterialsOffline(store, 'pvc', 0, 1, '3')).map(m => m.id)).toEqual(['1']);
        expect((await searchMaterialsOffline(store, 'pvc', 1, 1, '3')).map(m => m.id)).toEqual(['2']);
        expect(await searchMaterialsOffline(store, 'pvc', 0, 20, '999')).toEqual([]);
    });
});

describe('insertWithOfflineUuid / findIdByOfflineUuid', () => {
    it('grava offline_uuid; duplicata pelo offline_uuid conta como sucesso', async () => {
        insertResponses = [{ error: { code: '23505', message: 'duplicate key value violates unique constraint "ux_orders_visits_services_offline_uuid"' } }];
        await expect(insertWithOfflineUuid('orders_visits_services', { a: 1 }, 'uuid-1')).resolves.toBeUndefined();
        expect(insertCalls[0]).toEqual({ a: 1, offline_uuid: 'uuid-1' });
    });
    it('outra duplicata (não o UUID offline) continua erro', async () => {
        insertResponses = [{ error: { code: '23505', message: 'duplicate key value violates unique constraint "x_pkey"' } }];
        await expect(insertWithOfflineUuid('t', { a: 1 }, 'uuid-1')).rejects.toMatchObject({ code: '23505' });
    });
    it('banco ainda sem a 20261125: cai para client_uuid e lembra a coluna', async () => {
        insertResponses = [{ error: { code: 'PGRST204', message: "Could not find the 'offline_uuid' column" } }, { error: null }];
        await insertWithOfflineUuid('t', { a: 1 }, 'uuid-1');
        await insertWithOfflineUuid('t', { b: 2 }, 'uuid-2');
        expect(insertCalls).toEqual([{ a: 1, offline_uuid: 'uuid-1' }, { a: 1, client_uuid: 'uuid-1' }, { b: 2, client_uuid: 'uuid-2' }]);
    });
    it('sem nenhuma das colunas (migrations não aplicadas): grava sem o UUID', async () => {
        insertResponses = [
            { error: { code: 'PGRST204', message: "Could not find the 'offline_uuid' column" } },
            { error: { code: 'PGRST204', message: "Could not find the 'client_uuid' column" } },
            { error: null },
        ];
        await insertWithOfflineUuid('t', { a: 1 }, 'uuid-1');
        expect(insertCalls).toEqual([{ a: 1, offline_uuid: 'uuid-1' }, { a: 1, client_uuid: 'uuid-1' }, { a: 1 }]);
    });
    it('sem UUID: insert normal', async () => {
        await insertWithOfflineUuid('t', { a: 1 });
        expect(insertCalls).toEqual([{ a: 1 }]);
    });
    it('acha o id real pelo offline_uuid; banco antigo → client_uuid', async () => {
        selectResponses = [{ data: { id: 42 }, error: null }];
        expect(await findIdByOfflineUuid('t', 'u1')).toBe('42');
        expect(selectCalls).toEqual([['offline_uuid', 'u1']]);
        __resetOfflineUuidColumn();
        selectCalls.length = 0;
        selectResponses = [{ data: null, error: { code: '42703', message: 'column t.offline_uuid does not exist' } }, { data: { id: 7 }, error: null }];
        expect(await findIdByOfflineUuid('t', 'u2')).toBe('7');
        expect(selectCalls).toEqual([['offline_uuid', 'u2'], ['client_uuid', 'u2']]);
    });
});

describe('fila de APK anterior (chave clientUuid)', () => {
    it('offlineUuidOf lê os dois nomes', () => {
        expect(offlineUuidOf({ offlineUuid: 'a' })).toBe('a');
        expect(offlineUuidOf({ clientUuid: 'b' })).toBe('b');
        expect(offlineUuidOf({})).toBeUndefined();
    });
    it('remover um material tmp criado por APK antigo ainda anula a inclusão', () => {
        const spec = OFFLINE_FLOW_OPS.removeMaterialFromAsset;
        expect(spec.cancelsPending!(['tmp:old1', '1'], { method: 'addMaterialToAsset', args: ['7', '88', 1, 1, '1', { clientUuid: 'old1' }] })).toBe(true);
    });
    it('chave de ordem da inclusão antiga bate com a do item tmp', () => {
        expect(OFFLINE_FLOW_OPS.addMaterialToAsset.entityKey(['7', '88', 1, 1, '1', { clientUuid: 'old1' }])).toBe('material:tmp:old1');
    });
});

describe('incluir/remover veículo offline', () => {
    it('busca no cadastro baixado (descrição ou placa) e respeita o limite', async () => {
        const store = createMemoryStore();
        await store.put(OFFLINE_COLLECTIONS.catalog, 'vehicles:5', [
            { id: '1', description: 'Strada Branca', plates: 'ABC1D23' },
            { id: '2', description: 'Saveiro', plates: 'XYZ9K88' },
        ]);
        expect((await searchVehiclesOffline(store, 'strada', '5')).map(v => v.id)).toEqual(['1']);
        expect((await searchVehiclesOffline(store, 'xyz9', '5')).map(v => v.id)).toEqual(['2']);
        expect(await searchVehiclesOffline(store, '', '5', 1)).toHaveLength(1);
        expect(await searchVehiclesOffline(store, 'strada', '6')).toEqual([]);
        expect(filterVehicles([{ description: 'A', plates: 'B' }], '  ')).toHaveLength(1);
    });

    it('inclui linha de Km vazia com id temporário e dados do cadastro', async () => {
        const store = createMemoryStore();
        await store.put(OFFLINE_COLLECTIONS.catalog, 'vehicles:5', [{ id: '9', description: 'Strada', plates: 'ABC1D23' }]);
        await put(store, 'getOrderVisitVehicles', ['70'], []);
        const args = await OFFLINE_FLOW_OPS.addVehicleToOrderVisit.prepareArgs!(['70', '9', '1']);
        await OFFLINE_FLOW_OPS.addVehicleToOrderVisit.applyLocal(ctxOf(store), args);
        const [item] = await read(store, 'getOrderVisitVehicles', ['70']);
        expect(item).toMatchObject({ id: `tmp:${args[3].offlineUuid}`, vehicleId: '9', plates: 'ABC1D23', costType: 'odometer', recorderStart: null });
        // Encerrar offline continua exigindo o Km do veículo incluído.
        await expect(validateCloseVisitLocal(store, '70')).rejects.toThrow(/Km/);
    });

    it('Km e remoção do temporário seguem o insert e resolvem o id real', async () => {
        const args = await OFFLINE_FLOW_OPS.addVehicleToOrderVisit.prepareArgs!(['70', '9', '1']);
        const tmp = `tmp:${args[3].offlineUuid}`;
        const key = OFFLINE_FLOW_OPS.addVehicleToOrderVisit.entityKey(args);
        expect(OFFLINE_OPS.updateVehicleKm.entityKey([tmp, 100])).toBe(key);
        expect(OFFLINE_FLOW_OPS.removeVehicleFromOrderVisit.entityKey([tmp])).toBe(key);
        expect(OFFLINE_OPS.updateVehicleKm.tmpIdTable).toBe('orders_visits_vehicles');
        expect(OFFLINE_FLOW_OPS.removeVehicleFromOrderVisit.tmpIdTable).toBe('orders_visits_vehicles');
    });

    it('remover antes de subir anula insert + Km', async () => {
        const outbox = createOutbox(createMemoryOutboxStorage());
        const add = await OFFLINE_FLOW_OPS.addVehicleToOrderVisit.prepareArgs!(['70', '9', '1']);
        const tmp = `tmp:${add[3].offlineUuid}`;
        await outbox.enqueue({ method: 'addVehicleToOrderVisit', args: add, userUuid: 'u' });
        await outbox.enqueue({ method: 'updateVehicleKm', args: [tmp, 100, 150], userUuid: 'u' });
        await outbox.enqueue({ method: 'updateVehicleKm', args: ['33', 5], userUuid: 'u' });
        const spec = OFFLINE_FLOW_OPS.removeVehicleFromOrderVisit;
        const cancelled = await outbox.removeWhere(op => spec.cancelsPending!([tmp], op));
        expect(cancelled.map(c => c.method)).toEqual(['addVehicleToOrderVisit', 'updateVehicleKm']);
        expect((spec.skipIfCancelled as Function)(cancelled)).toBe(true);
    });
});

describe('equipe offline', () => {
    it('inclui membro com nome da lista de usuários e não duplica', async () => {
        const store = createMemoryStore();
        await put(store, 'getUsers', [], [{ id: '12', nameShort: 'Messias', avatarUrl: 'a.png' }]);
        await put(store, 'getOrderVisitTeam', ['70'], [{ id: '1', userId: 3, isLeader: true, userName: 'Líder' }]);
        const args = await OFFLINE_FLOW_OPS.addTeamMember.prepareArgs!(['70', '12']);
        expect(args[2]).toEqual({ idempotent: true });
        await OFFLINE_FLOW_OPS.addTeamMember.applyLocal(ctxOf(store), args);
        await OFFLINE_FLOW_OPS.addTeamMember.applyLocal(ctxOf(store), args);
        const team = await read(store, 'getOrderVisitTeam', ['70']);
        expect(team).toHaveLength(2);
        expect(team[1]).toMatchObject({ userId: '12', userName: 'Messias', userAvatarUrl: 'a.png', isLeader: false });
    });

    it('remover tira da lista; se a inclusão não subiu, anula e não vai ao servidor', async () => {
        const store = createMemoryStore();
        await put(store, 'getOrderVisitTeam', ['70'], [{ id: '1', userId: 3 }, { id: '2', userId: 12 }]);
        await OFFLINE_FLOW_OPS.removeTeamMember.applyLocal(ctxOf(store), ['70', '12']);
        expect((await read(store, 'getOrderVisitTeam', ['70'])).map((m: any) => m.userId)).toEqual([3]);

        const outbox = createOutbox(createMemoryOutboxStorage());
        await outbox.enqueue({ method: 'addTeamMember', args: ['70', '12', { idempotent: true }], userUuid: 'u' });
        await outbox.enqueue({ method: 'addTeamMember', args: ['70', '13', { idempotent: true }], userUuid: 'u' });
        const spec = OFFLINE_FLOW_OPS.removeTeamMember;
        const cancelled = await outbox.removeWhere(op => spec.cancelsPending!(['70', '12'], op));
        expect(cancelled.map(c => c.args[1])).toEqual(['12']);
        expect(spec.skipIfCancelled).toBe(true);
        expect(spec.entityKey(['70', '12'])).toBe(OFFLINE_FLOW_OPS.addTeamMember.entityKey(['70', '12']));
    });
});

describe('confirmação de equipe/transporte sem internet', () => {
    it('aplica no cache a confirmação do líder e usa uma só chave por visita', async () => {
        const store = createMemoryStore();
        await put(store, 'getVisitSetupConfirmation', ['70'], { confirmedAt: null, confirmedBy: null });
        const ctx = { ...ctxOf(store), now: () => Date.parse('2026-12-25T02:30:00Z') };
        await OFFLINE_FLOW_OPS.confirmVisitSetup.applyLocal(ctx, ['70', '3']);
        expect(await read(store, 'getVisitSetupConfirmation', ['70'])).toMatchObject({ confirmedBy: '3' });
        // Horário de São Paulo, como o serviço grava no banco.
        expect((await read(store, 'getVisitSetupConfirmation', ['70'])).confirmedAt).toBe('2026-12-24T23:30:00');
        expect(OFFLINE_FLOW_OPS.confirmVisitSetup.entityKey(['70', '3'])).toBe(OFFLINE_FLOW_OPS.confirmVisitSetup.entityKey(['70', '9']));
    });
});

describe('localização do ativo sem internet', () => {
    it('incluir ativo copia a localização do catálogo em origem e destino', async () => {
        const store = createMemoryStore();
        await store.put(OFFLINE_COLLECTIONS.catalog, 'assets:unit:13', [{ id: '501', code: 'MTR-01', tagSubLocationId: '1', tagSubLocationCode: 'SUC' }]);
        const args = await OFFLINE_FLOW_OPS.addAssetToOrderVisit.prepareArgs!(['70', '501', '3']);
        await OFFLINE_FLOW_OPS.addAssetToOrderVisit.applyLocal(ctxOf(store), args);
        const [item] = await read(store, 'getOrderVisitAssets', ['70']);
        expect(item).toMatchObject({
            beforeTagSubLocationId: '1', afterTagSubLocationId: '1',
            beforeTagSubLocationCode: 'SUC', afterTagSubLocationCode: 'SUC',
        });
    });

    it('a escolha feita na movimentação aparece no relatório em cache', async () => {
        const store = createMemoryStore();
        await put(store, 'getOrderVisitAssetById', ['7'], { id: '7', ovId: '70' });
        await OFFLINE_OPS.updateOrderVisitAsset.applyLocal(ctxOf(store), ['7', { after_tag_sub_location_id: 2 }]);
        expect(await read(store, 'getOrderVisitAssetById', ['7'])).toMatchObject({ afterTagSubLocationId: '2' });
    });
});

describe('registrador obrigatório sem internet', () => {
    it('incluir ativo leva a exigência da posição, do catálogo', async () => {
        const store = createMemoryStore();
        await store.put(OFFLINE_COLLECTIONS.catalog, 'assets:unit:13', [{ id: '501', code: 'MTR-01', unitAssetTagRequiresRecorder: true }]);
        const args = await OFFLINE_FLOW_OPS.addAssetToOrderVisit.prepareArgs!(['70', '501', '3']);
        await OFFLINE_FLOW_OPS.addAssetToOrderVisit.applyLocal(ctxOf(store), args);
        const [item] = await read(store, 'getOrderVisitAssets', ['70']);
        expect(item).toMatchObject({ recorderRequired: true, recorderWaiverReason: null });
    });

    it('o motivo informado aparece no relatório em cache', async () => {
        const store = createMemoryStore();
        await put(store, 'getOrderVisitAssetById', ['7'], { id: '7', ovId: '70' });
        await OFFLINE_OPS.updateOrderVisitAsset.applyLocal(ctxOf(store), ['7', { recorder_waiver_reason: 'visor quebrado' }]);
        expect(await read(store, 'getOrderVisitAssetById', ['7'])).toMatchObject({ recorderWaiverReason: 'visor quebrado' });
    });
});

describe('A/D informado no lançamento', () => {
    it('prepareArgs dos três preserva o discount e acrescenta o offlineUuid', async () => {
        const m = await OFFLINE_FLOW_OPS.addMaterialToAsset.prepareArgs!(['7', '88', 1, 1, '1', { discount: 0.9 }]);
        const s = await OFFLINE_FLOW_OPS.addServiceToOrderVisit.prepareArgs!(['500', '5', '1', 1, { discount: 0.9 }]);
        const v = await OFFLINE_FLOW_OPS.addVehicleToOrderVisit.prepareArgs!(['70', '9', '1', { discount: 0.9 }]);
        for (const opts of [m[5], s[4], v[3]]) {
            expect(opts.discount).toBe(0.9);
            expect(opts.offlineUuid).toBeTruthy();
        }
    });

    it('material offline calcula com o A/D; sem ele (fila antiga) vale 1', async () => {
        const store = createMemoryStore();
        await put(store, 'getOrderVisitAssetMaterials', ['7'], []);
        await OFFLINE_FLOW_OPS.addMaterialToAsset.applyLocal(ctxOf(store), ['7', '88', 2, 10, '1', { offlineUuid: 'a', discount: 0.9 }]);
        await OFFLINE_FLOW_OPS.addMaterialToAsset.applyLocal(ctxOf(store), ['7', '88', 2, 10, '1', { offlineUuid: 'b' }]);
        const list = await read(store, 'getOrderVisitAssetMaterials', ['7']);
        expect(list[0]).toMatchObject({ discount: 0.9, valueTotal: 18 });
        expect(list[1]).toMatchObject({ discount: 1, valueTotal: 20 });
    });

    it('serviço offline: o A/D informado vence o do serviço em cache', async () => {
        const store = createMemoryStore();
        await put(store, 'getContractServices', ['10'], [{ id: '5', serviceId: '50', valueUnit: 100, discount: 0.95 }]);
        await put(store, 'getOrderVisitServices', ['500'], []);
        await OFFLINE_FLOW_OPS.addServiceToOrderVisit.applyLocal(ctxOf(store), ['500', '5', '1', 1, { offlineUuid: 'a', discount: 0.8 }]);
        await OFFLINE_FLOW_OPS.addServiceToOrderVisit.applyLocal(ctxOf(store), ['500', '5', '1', 1, { offlineUuid: 'b' }]);
        const list = await read(store, 'getOrderVisitServices', ['500']);
        expect(list[0]).toMatchObject({ discount: 0.8, valueTotal: 80 });
        expect(list[1]).toMatchObject({ discount: 0.95, valueTotal: 95 });
    });

    it('veículo offline guarda o A/D', async () => {
        const store = createMemoryStore();
        await put(store, 'getOrderVisitVehicles', ['70'], []);
        await OFFLINE_FLOW_OPS.addVehicleToOrderVisit.applyLocal(ctxOf(store), ['70', '9', '1', { offlineUuid: 'a', discount: 0.9 }]);
        expect((await read(store, 'getOrderVisitVehicles', ['70']))[0].discount).toBe(0.9);
    });

    it('editar material offline mantém o A/D no total', async () => {
        const store = createMemoryStore();
        setOfflineOpsStore(store);
        await put(store, 'getOrderVisitAssetMaterials', ['7'], [{ id: '12', amount: 1, valueUnit: 10, discount: 1 }]);
        await OFFLINE_OPS.updateMaterialInAsset.applyLocal(ctxOf(store), ['12', { amount: 2, discount: 0.9 }]);
        expect((await read(store, 'getOrderVisitAssetMaterials', ['7']))[0].valueTotal).toBe(18);
    });

    it('servidor: grava o discount informado', async () => {
        selectResponses = [{ data: { ov_id: 500, asset_id: 3 }, error: null }, { data: { value_unit: 100, discount: 1, service_id: 50 }, error: null }];
        await materialsService.addMaterialToAsset('7', '88', 2, 10, '1', { discount: 0.9 });
        await visitsService.addServiceToOrderVisit('500', '5', '1', 2, { discount: 0.9 });
        await visitsService.addVehicleToOrderVisit('500', '9', '1', { discount: 0.9 });
        expect(insertCalls.map(r => r.discount)).toEqual([0.9, 0.9, 0.9]);
        expect(insertCalls[1].value_total).toBe(180);
    });

    it('servidor sem A/D: material e veículo não enviam discount', async () => {
        selectResponses = [{ data: { ov_id: 500, asset_id: 3 }, error: null }];
        await materialsService.addMaterialToAsset('7', '88', 2, 10, '1');
        await visitsService.addVehicleToOrderVisit('500', '9', '1');
        insertCalls.forEach(row => expect(row).not.toHaveProperty('discount'));
    });
});

describe('A/D do Km rodado offline', () => {
    it('updateVehicleDiscount atualiza o A/D e o total no cache', async () => {
        const store = createMemoryStore();
        await put(store, 'getOrderVisitVehicles', ['70'], [{ id: '10', recorderStart: 1000, recorderEnd: 1020, valueUnit: 1, valueTotal: 20, discount: 1 }]);
        await OFFLINE_OPS.updateVehicleDiscount.applyLocal(ctxOf(store), ['10', 0.9]);
        expect((await read(store, 'getOrderVisitVehicles', ['70']))[0]).toMatchObject({ discount: 0.9, valueTotal: 18 });
        expect(OFFLINE_OPS.updateVehicleDiscount.entityKey(['10', 0.9])).toBe(OFFLINE_OPS.updateVehicleKm.entityKey(['10']));
    });
});

describe('observações do material offline', () => {
    it('updateMaterialInAsset guarda comments sem mexer nos valores', async () => {
        const store = createMemoryStore();
        setOfflineOpsStore(store);
        await put(store, 'getOrderVisitAssetMaterials', ['7'], [{ id: '12', amount: 2, valueUnit: 10, discount: 1 }]);
        await OFFLINE_OPS.updateMaterialInAsset.applyLocal(ctxOf(store), ['12', { comments: 'NF 55' }]);
        expect((await read(store, 'getOrderVisitAssetMaterials', ['7']))[0]).toMatchObject({ comments: 'NF 55', amount: 2, valueTotal: 20 });
    });
});

describe('observações do serviço offline', () => {
    it('updateOrderVisitService guarda comments sem mexer nos valores', async () => {
        const store = createMemoryStore();
        setOfflineOpsStore(store);
        await put(store, 'getOrderVisitServices', ['9'], [{ id: '4', amount: 2, valueUnit: 10, discount: 1 }]);
        await OFFLINE_OPS.updateOrderVisitService.applyLocal(ctxOf(store), ['4', { comments: ' NF 55 ' }]);
        expect((await read(store, 'getOrderVisitServices', ['9']))[0]).toMatchObject({ comments: 'NF 55', amount: 2, valueTotal: 20 });
    });
});
