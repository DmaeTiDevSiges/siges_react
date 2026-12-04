let mockLocations: () => any;
jest.mock('../core/supabase', () => ({
    supabase: {
        from: (table: string) => {
            const result = () => {
                if (table === 'units') return { data: [{ id: 10 }], error: null };
                if (table === 'v_units_assets_tags') return { data: [{ id: 1 }, { id: 2 }], error: null };
                return mockLocations();
            };
            const q: any = {
                select: () => q, eq: () => q, in: () => q, not: () => q, order: () => q,
                then: (ok: any, fail: any) => new Promise(r => r(result())).then(ok, fail),
            };
            return q;
        },
    },
}));
jest.mock('../media/r2Service', () => ({ r2Service: {} }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: () => '' }));

import { assetsService } from './assetsService';

describe('painel de disponibilidade — localização das posições', () => {
    it('junta as coordenadas pelo id', async () => {
        mockLocations = () => ({ data: [{ id: 2, latitude: -29.9, longitude: -51.1 }], error: null });
        const rows = await assetsService.getUnitsAssetsTagsDashboard('1');
        expect(rows[1]).toMatchObject({ position_latitude: -29.9, position_longitude: -51.1 });
        expect(rows[0].position_latitude).toBeNull();
    });

    it.each([
        ['erro retornado', () => ({ data: null, error: { message: 'column does not exist' } })],
        ['erro lançado', () => { throw new Error('sem rede'); }],
    ])('falha na consulta de coordenadas (%s) não derruba o painel', async (_n, fail) => {
        mockLocations = fail;
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => { });
        const rows = await assetsService.getUnitsAssetsTagsDashboard('1');
        expect(rows).toHaveLength(2);
        expect(rows[1].position_latitude).toBeNull();
        warn.mockRestore();
    });
});
