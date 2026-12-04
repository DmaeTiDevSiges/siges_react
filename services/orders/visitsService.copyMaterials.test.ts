const mockFrom = jest.fn();
jest.mock('../core/supabase', () => ({ supabase: { from: (t: string) => mockFrom(t) } }));
jest.mock('./ordersService', () => ({ ordersService: {} }));
jest.mock('../users/usersService', () => ({ usersService: {} }));
jest.mock('../media/r2Service', () => ({ r2Service: {} }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: jest.fn() }));

import { visitsService } from './visitsService';

describe('copiar relatório do ativo - materiais', () => {
    it('leva is_price_manual junto com o valor', async () => {
        const inserted: any[] = [];
        const selected: string[] = [];
        mockFrom.mockImplementation((table: string) => {
            const rows = table === 'orders_visits_assets_materials'
                ? [{ material_id: 8, amount: 2, value_unit: 99, discount: 1, comments: null, is_price_manual: true }]
                : [];
            const single = { id: 1, ov_id: 9, asset_id: 5, processing_id: 1 };
            const q: any = { then: (ok: any, fail: any) => Promise.resolve({ data: rows, error: null }).then(ok, fail) };
            for (const n of ['update', 'eq', 'in', 'order', 'limit']) q[n] = jest.fn(() => q);
            q.select = jest.fn((cols: string) => { if (table === 'orders_visits_assets_materials') selected.push(cols); return q; });
            q.single = jest.fn().mockResolvedValue({ data: single, error: null });
            q.maybeSingle = q.single;
            q.insert = jest.fn((r: any) => { if (table === 'orders_visits_assets_materials') inserted.push(...r); return q; });
            return q;
        });
        await visitsService.copyOrderVisitAssetReport('2', '1', '1');
        expect(selected.join()).toContain('is_price_manual');
        expect(inserted[0]).toMatchObject({ value_unit: 99, is_price_manual: true });
    });
});
