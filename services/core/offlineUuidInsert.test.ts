// Inclusão offline que bate numa linha que já existe (ex.: unique_ov_asset).
const calls: { op: string; args: unknown[] }[] = [];
let responses: Record<string, any[]> = {};

jest.mock('./supabase', () => ({
    supabase: {
        from: (table: string) => {
            let kind = 'select';
            const q: any = {};
            const chain = (op: string) => (...args: unknown[]) => {
                calls.push({ op, args: op === 'from' ? [table] : args });
                return q;
            };
            q.select = (...args: unknown[]) => {
                calls.push({ op: 'select', args });
                return q;
            };
            q.match = chain('match');
            q.eq = chain('eq');
            q.is = chain('is');
            q.insert = async (row: unknown) => {
                calls.push({ op: 'insert', args: [row] });
                return responses.insert?.shift() ?? { error: null };
            };
            q.update = (row: unknown) => {
                kind = 'update';
                calls.push({ op: 'update', args: [row] });
                return q;
            };
            q.maybeSingle = async () => responses.select?.shift() ?? { data: null, error: null };
            q.then = (ok: any, fail: any) => Promise.resolve(responses[kind]?.shift() ?? { data: [], error: null }).then(ok, fail);
            return q;
        },
    },
}));

import { __resetOfflineUuidColumn, insertWithOfflineUuid } from './offlineUuidInsert';

const dupOvAsset = { error: { code: '23505', message: 'duplicate key value violates unique constraint "unique_ov_asset"' } };
const adopt = { constraint: 'unique_ov_asset', match: { ov_id: 70, asset_id: 1 } };
const ops = (op: string) => calls.filter(c => c.op === op).map(c => c.args);

beforeEach(() => {
    calls.length = 0;
    responses = {};
    __resetOfflineUuidColumn();
});

describe('insertWithOfflineUuid — ativo que já está na visita', () => {
    it('assume a linha existente sem uuid: grava nela o offline_uuid', async () => {
        responses = {
            insert: [dupOvAsset],
            select: [{ data: { id: 5, offline_uuid: null }, error: null }],
            update: [{ data: [{ id: 5 }], error: null }],
        };
        await expect(insertWithOfflineUuid('orders_visits_assets', { ov_id: 70, asset_id: 1 }, 'u1', adopt)).resolves.toBeUndefined();
        expect(ops('match')).toEqual([[{ ov_id: 70, asset_id: 1 }]]);
        expect(ops('update')).toEqual([[{ offline_uuid: 'u1' }]]);
        expect(ops('eq')).toEqual([['id', 5]]);
        expect(ops('is')).toEqual([['offline_uuid', null]]);
    });

    it('linha já assumida num envio anterior (mesmo uuid): sucesso sem update', async () => {
        responses = { insert: [dupOvAsset], select: [{ data: { id: 5, offline_uuid: 'u1' }, error: null }] };
        await expect(insertWithOfflineUuid('orders_visits_assets', {}, 'u1', adopt)).resolves.toBeUndefined();
        expect(ops('update')).toEqual([]);
    });

    it('linha de outra inclusão offline (outro uuid): continua erro', async () => {
        responses = { insert: [dupOvAsset], select: [{ data: { id: 5, offline_uuid: 'outro' }, error: null }] };
        await expect(insertWithOfflineUuid('orders_visits_assets', {}, 'u1', adopt)).rejects.toMatchObject({ code: '23505' });
        expect(ops('update')).toEqual([]);
    });

    it('outro aparelho assumiu no meio (update não pega linha): continua erro', async () => {
        responses = {
            insert: [dupOvAsset],
            select: [{ data: { id: 5, offline_uuid: null }, error: null }],
            update: [{ data: [], error: null }],
        };
        await expect(insertWithOfflineUuid('orders_visits_assets', {}, 'u1', adopt)).rejects.toMatchObject({ code: '23505' });
    });

    it('sem adoptOnDuplicate: unique_ov_asset continua erro', async () => {
        responses = { insert: [dupOvAsset] };
        await expect(insertWithOfflineUuid('orders_visits_assets', {}, 'u1')).rejects.toMatchObject({ code: '23505' });
    });

    it('duplicata de outra constraint não é assumida', async () => {
        responses = { insert: [{ error: { code: '23505', message: 'duplicate key value violates unique constraint "x_pkey"' } }] };
        await expect(insertWithOfflineUuid('orders_visits_assets', {}, 'u1', adopt)).rejects.toMatchObject({ code: '23505' });
        expect(ops('match')).toEqual([]);
    });

    it('sem uuid (fluxo online): não assume, erro normal', async () => {
        responses = { insert: [dupOvAsset] };
        await expect(insertWithOfflineUuid('orders_visits_assets', {}, undefined, adopt)).rejects.toMatchObject({ code: '23505' });
    });
});
