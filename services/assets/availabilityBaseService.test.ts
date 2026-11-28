const mockPages: Record<string, any[][]> = {};
const mockRanges: [string, number, number][] = [];
let mockFail = '';
jest.mock('../core/supabase', () => ({
    supabase: {
        from: (table: string) => {
            const q: any = {
                select: () => q, eq: () => q, order: () => q,
                range: (a: number, b: number) => {
                    mockRanges.push([table, a, b]);
                    return Promise.resolve(table === mockFail ? { data: null, error: new Error(`falhou ${table}`) } : { data: (mockPages[table] || [])[a / 1000] || [], error: null });
                },
            };
            return q;
        },
    },
}));
jest.mock('../companies/companiesService', () => ({ companiesService: { getCompanies: async () => [{ id: '7' }] } }));

import { availabilityBaseService } from './availabilityBaseService';

const rows = (n: number, from = 0) => Array.from({ length: n }, (_, i) => ({ id: from + i }));

beforeEach(() => {
    mockRanges.length = 0; mockFail = '';
    for (const k of Object.keys(mockPages)) delete mockPages[k];
    Object.assign(mockPages, {
        v_units: [rows(1000), rows(200, 1000)], v_units_assets_tags: [rows(2)], cfg_units_assets_tags: [rows(2)],
        cfg_units_assets_tags_links: [[]], cfg_assets_unavailable_reasons: [rows(1)], users: [rows(1)],
    });
});

describe('availabilityBaseService', () => {
    it('baixa todas as páginas', async () => {
        const base = await availabilityBaseService.getUnitAvailabilityBase();
        expect(base.units).toHaveLength(1200);
        expect(mockRanges.filter(r => r[0] === 'v_units')).toEqual([['v_units', 0, 999], ['v_units', 1000, 1999]]);
        expect(base.companies).toEqual([{ id: '7' }]);
    });

    it('erro em qualquer consulta é propagado', async () => {
        mockFail = 'cfg_units_assets_tags';
        await expect(availabilityBaseService.getUnitAvailabilityBase()).rejects.toThrow('falhou cfg_units_assets_tags');
    });

    it('situação: só setores e vínculos', async () => {
        const status = await availabilityBaseService.getUnitAvailabilityStatus();
        expect(Object.keys(status).sort()).toEqual(['links', 'nodes', 'tagViews']);
    });
});
