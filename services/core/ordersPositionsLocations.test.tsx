let mockResults: Record<string, any>;
const mockIn = jest.fn();
jest.mock('./supabase', () => ({
    supabase: {
        from: (table: string) => {
            const q: any = {
                select: () => q, not: () => q,
                in: (column: string, ids: number[]) => { mockIn(table, column, ids); return q; },
                then: (ok: any, fail: any) => Promise.resolve(mockResults[table]).then(ok, fail),
            };
            return q;
        },
    },
}));
jest.mock('../media/r2Service', () => ({ r2Service: {} }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: jest.fn() }));

import { unitsService } from './unitsService';

describe('unitsService.getOrdersPositionsLocations', () => {
    beforeEach(() => {
        mockIn.mockClear();
        mockResults = {
            orders: { data: [{ id: 7, unit_asset_tag_id: 20 }, { id: 8, unit_asset_tag_id: 20 }, { id: 9, unit_asset_tag_id: 21 }], error: null },
            cfg_units_assets_tags: { data: [{ id: 20, unit_id: 1, latitude: -29.9, longitude: -51.1 }], error: null },
        };
    });

    it('localiza cada OS pelo unit_asset_tag_id; sem localização fica de fora', async () => {
        const at = { unitId: '1', latitude: -29.9, longitude: -51.1 };
        await expect(unitsService.getOrdersPositionsLocations(['7', '8', '9'])).resolves.toEqual([
            { orderId: '7', ...at },
            { orderId: '8', ...at },
        ]);
        expect(mockIn).toHaveBeenCalledWith('cfg_units_assets_tags', 'id', [20, 21]);
    });

    it.each(['orders', 'cfg_units_assets_tags'])('falha em %s devolve lista vazia', async table => {
        mockResults[table] = { data: null, error: new Error('sem rede') };
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => { });
        await expect(unitsService.getOrdersPositionsLocations(['7'])).resolves.toEqual([]);
        warn.mockRestore();
    });
});
