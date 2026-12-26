const mockInserts: { table: string; row: any }[] = [];
let mockVisitCount: { count: number | null; error: unknown } = { count: 0, error: null };

jest.mock('../core/supabase', () => ({
    supabase: {
        auth: { getUser: async () => ({ data: { user: null } }) },
        from: (table: string) => {
            const rows: Record<string, any> = {
                orders: { parent_id: null, team_leader_id: 9, order_mask: '10.1.2026', requested_services: 'Trocar selo', client_id: 1, unit_id: 1 },
                users: { name_short: 'Líder A', mobile_whatsapp: null },
                clients: { name: 'Cliente' },
                units: { description_full: 'Estação' },
            };
            const result = () => (table === 'orders_visits' ? { data: null, ...mockVisitCount } : { data: rows[table] ?? null, error: null });
            const q: any = {
                select: () => q, eq: () => q, single: () => q, maybeSingle: () => q, update: () => q,
                insert: (row: any) => { mockInserts.push({ table, row }); return q; },
                then: (ok: any, fail: any) => Promise.resolve(result()).then(ok, fail),
            };
            return q;
        },
    },
}));
jest.mock('../media/r2Service', () => ({ r2Service: {} }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: jest.fn() }));

import { ordersService } from './ordersService';

describe('ordersService.scheduleOrder', () => {
    it('o aviso ao líder traz a data marcada', async () => {
        await ordersService.scheduleOrder('5', '2031-03-07T14:30:00');
        const notice = mockInserts.find(i => i.table === 'users_notifications')?.row;
        expect(notice.body).toContain('Agendada para: 07/03/2031 14:30 h');
        expect(notice.body).not.toContain('Data hora:');
    });
});

describe('ordersService.hasActiveVisits', () => {
    it('falha na consulta não vira "sem visitas"', async () => {
        mockVisitCount = { count: null, error: new Error('sem rede') };
        await expect(ordersService.hasActiveVisits('5')).rejects.toThrow('sem rede');
        mockVisitCount = { count: 2, error: null };
        await expect(ordersService.hasActiveVisits('5')).resolves.toBe(true);
    });
});
