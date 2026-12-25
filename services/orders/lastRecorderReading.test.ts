let mockResults: Record<string, any> = {};
const mockCalls: any[][] = [];
jest.mock('../core/supabase', () => ({
    supabase: {
        from: (table: string) => {
            const q: any = {};
            for (const m of ['select', 'eq', 'neq', 'in', 'or', 'order', 'limit', 'lt', 'maybeSingle']) {
                q[m] = (...a: unknown[]) => { mockCalls.push([table, m, ...a]); return q; };
            }
            q.then = (ok: any, fail: any) => Promise.resolve(mockResults[table]).then(ok, fail);
            return q;
        },
    },
}));

import { getSectorRecorder, pickLastReading } from './lastRecorderReading';

const row = (over: Record<string, unknown> = {}) => ({
    before_unit_asset_tag_id: 8, after_unit_asset_tag_id: 8, is_moved: false,
    before_recorder: 100, after_recorder: 100, reported_at: '2026-12-20T10:00:00', ...over,
});

beforeEach(() => {
    mockCalls.length = 0;
    mockResults = { orders_visits_assets: { data: [row()], error: null }, cfg_units_assets_tags: { data: { operation_unit: 'h' }, error: null } };
});

describe('pickLastReading', () => {
    it('sem movimentação vale o Depois; sem ele, o Antes', () => {
        expect(pickLastReading([row({ after_recorder: 120 })], '8')).toEqual({ value: 120, at: '2026-12-20T10:00:00' });
        expect(pickLastReading([row({ after_recorder: null })], '8')).toMatchObject({ value: 100 });
    });
    it('ativo que saiu do setor: vale o Antes (o Depois é do setor de destino)', () => {
        expect(pickLastReading([row({ is_moved: true, after_unit_asset_tag_id: 9, after_recorder: 500 })], '8')).toMatchObject({ value: 100 });
    });
    it('ativo que veio de outro setor: vale o Depois', () => {
        expect(pickLastReading([row({ is_moved: true, before_unit_asset_tag_id: 9, after_recorder: 500 })], '8')).toMatchObject({ value: 500 });
    });
    it('pula linhas sem leitura deste setor; zero é leitura', () => {
        const other = row({ is_moved: true, before_unit_asset_tag_id: 9, after_recorder: null });
        expect(pickLastReading([other, row({ before_recorder: 0, after_recorder: 0 })], '8')).toMatchObject({ value: 0 });
        expect(pickLastReading([other], '8')).toBeNull();
    });
});

describe('getSectorRecorder', () => {
    it('busca no setor, fora do próprio relatório e dos rascunhos/rejeitados', async () => {
        expect(await getSectorRecorder({ ovaId: '5', unitAssetTagId: '8' })).toEqual({ unit: 'h', last: { value: 100, at: '2026-12-20T10:00:00' } });
        expect(mockCalls).toContainEqual(['orders_visits_assets', 'neq', 'id', 5]);
        expect(mockCalls).toContainEqual(['orders_visits_assets', 'in', 'processing_id', [2, 3, 5]]);
        expect(mockCalls).toContainEqual(['orders_visits_assets', 'eq', 'is_deleted', false]);
        expect(mockCalls.some(c => c[1] === 'lt')).toBe(false);
    });
    it('relatório já reportado: só o que veio antes dele', async () => {
        await getSectorRecorder({ ovaId: '5', unitAssetTagId: '8', reportedAt: '2026-12-22T10:00:00' });
        expect(mockCalls).toContainEqual(['orders_visits_assets', 'lt', 'reported_at', '2026-12-22T10:00:00']);
    });
    it('nenhuma marcação anterior: null, com a unidade do setor; falha: undefined', async () => {
        mockResults.orders_visits_assets = { data: [], error: null };
        expect(await getSectorRecorder({ ovaId: '5', unitAssetTagId: '8' })).toEqual({ unit: 'h', last: null });
        mockResults.orders_visits_assets = { data: null, error: { message: 'x' } };
        expect(await getSectorRecorder({ ovaId: '5', unitAssetTagId: '8' })).toEqual({ unit: 'h', last: undefined });
        expect(await getSectorRecorder({ ovaId: '5' })).toEqual({ unit: null, last: undefined });
    });
    it('setor sem unidade de operação', async () => {
        mockResults.cfg_units_assets_tags = { data: null, error: null };
        expect(await getSectorRecorder({ ovaId: '5', unitAssetTagId: '8' })).toMatchObject({ unit: null, last: { value: 100 } });
    });
});
