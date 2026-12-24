const mockTables: Record<string, { data: any[] | null; error: unknown }> = {};
const mockQueried: string[] = [];
jest.mock('../core/supabase', () => ({
    supabase: {
        from: (table: string) => {
            mockQueried.push(table);
            const q: any = { then: (ok: any, fail: any) => Promise.resolve(mockTables[table]).then(ok, fail) };
            for (const m of ['select', 'in', 'eq', 'not', 'order']) q[m] = () => q;
            return q;
        },
    },
}));

import { withSuspendedReasons } from './suspendedReasons';

const reasons = (orders: any[]) => orders.map(o => o.suspendedReasonDescription);
beforeEach(() => {
    mockQueried.length = 0;
    mockTables.orders = { data: [{ id: 40, parent_id: 9 }, { id: 41, parent_id: 9 }], error: null };
    mockTables.orders_visits = {
        data: [
            { o_id: 40, ov_ended_at: '2026-12-01T10:00:00', ov_o_suspended_reason_id: 1 },
            { o_id: 40, ov_ended_at: '2026-12-05T10:00:00', ov_o_suspended_reason_id: 2 },
            { o_id: 41, ov_ended_at: '2026-12-08T10:00:00', ov_o_suspended_reason_id: 1 },
        ],
        error: null,
    };
    mockTables.cfg_orders_suspended_reasons = { data: [{ id: 1, description: 'AGUARDANDO MATERIAL' }, { id: 2, description: 'CHUVA' }], error: null };
});

it('OS usa o motivo da última visita que a suspendeu; SS, o da OS suspensa mais recente', async () => {
    const result = await withSuspendedReasons([{ id: '40', parentId: 9, statusId: 6 }, { id: '9', statusId: 6 }, { id: '50', parentId: 9, statusId: 5 }] as any);
    expect(reasons(result)).toEqual(['CHUVA', 'AGUARDANDO MATERIAL', undefined]);
});

it('sem suspensas não consulta o banco', async () => {
    const orders = [{ id: '50', statusId: 5 }] as any;
    expect(await withSuspendedReasons(orders)).toBe(orders);
    expect(mockQueried).toEqual([]);
});

it('falha na consulta mantém a lista', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockTables.orders_visits = { data: null, error: new Error('sem rede') };
    const orders = [{ id: '40', parentId: 9, statusId: 6 }] as any;
    expect(await withSuspendedReasons(orders)).toBe(orders);
});
