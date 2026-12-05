const asked: { table: string; columns: string }[] = [];
const rows: Record<string, unknown[]> = { v_orders: [{ id: 1, status_id: 3, team_leader_id: 10, team_leader_name_short: 'Ana' }] };
const chain = (table: string): any => {
    const proxy: any = new Proxy({}, {
        get: (_t, name: string) => {
            if (name === 'then') return (ok: any) => Promise.resolve({ data: rows[table] || [], error: null, count: (rows[table] || []).length }).then(ok);
            return (...args: unknown[]) => { if (name === 'select') asked.push({ table, columns: String(args[0] ?? '') }); return proxy; };
        },
    });
    return proxy;
};
jest.mock('../core/supabase', () => ({ supabase: { from: (t: string) => chain(t), rpc: () => Promise.resolve({ data: null, error: null }) } }));
jest.mock('../users/usersService', () => ({ usersService: { getCurrentUser: jest.fn().mockResolvedValue(null) } }));
jest.mock('../media/r2Service', () => ({ r2Service: {} }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: jest.fn(() => '') }));

import { ordersService } from './ordersService';

describe('getOrdersFilters — líderes de equipe', () => {
    it('não pede a posição à tabela users (colunas removidas na 20261122: dava erro 400)', async () => {
        const { data } = await ordersService.getOrdersFilters({ skipCount: true } as any);
        expect(data[0]).toMatchObject({ id: '1', teamLeaderId: '10', teamLeaderNameShort: 'Ana' });
        expect(asked.filter(q => q.table === 'users' && /latitude|longitude/.test(q.columns))).toEqual([]);
    });
});
