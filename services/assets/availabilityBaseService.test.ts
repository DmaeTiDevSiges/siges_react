const mockPages: Record<string, any[][]> = {};
const mockRanges: [string, number, number][] = [];
const mockFilters: unknown[][] = [];
const mockSelects: [string, string][] = [];
let mockFail = '';
jest.mock('../core/supabase', () => ({
    supabase: {
        from: (table: string) => {
            const q: any = {
                select: (columns: string) => { mockSelects.push([table, columns]); return q; }, order: () => q,
                eq: (column: string, value: unknown) => { mockFilters.push([table, column, value]); return q; },
                in: (column: string, values: unknown) => { mockFilters.push([table, column, values]); return q; },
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
    mockRanges.length = 0; mockFilters.length = 0; mockSelects.length = 0; mockFail = '';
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

    it('situação de uma unidade: filtra setores pela unidade e vínculos pelos setores dela', async () => {
        await availabilityBaseService.getUnitAvailabilityStatus('13');
        expect(mockFilters).toEqual(expect.arrayContaining([
            ['v_units_assets_tags', 'unit_id', '13'],
            ['cfg_units_assets_tags', 'unit_id', '13'],
            ['cfg_units_assets_tags_links', 'unit_asset_tag_id', [0, 1]],
        ]));
    });

    it('da visão vêm só o que a tabela não tem (a tabela vai completa)', async () => {
        Object.assign(mockPages, {
            v_units_assets_tags: [[{ id: 8, unit_id: 13, asset_tag_id: 3, last_reported_at: null, tag_description: 'MEDICAO', last_reported_user_name_short: null }]],
            cfg_units_assets_tags: [[{ id: 8, unit_id: 13, asset_tag_id: 3, last_reported_at: null, parent_id: null }]],
        });
        jest.resetModules(); // as colunas ficam guardadas no módulo
        const { availabilityBaseService: fresh } = require('./availabilityBaseService');
        await fresh.getUnitAvailabilityStatus();
        await fresh.getUnitAvailabilityStatus('13');
        const view = mockSelects.filter(s => s[0] === 'v_units_assets_tags').map(s => s[1]);
        const slim = 'id, unit_id, tag_description, last_reported_user_name_short';
        // A primeira consulta é a amostra que descobre as colunas; ela não se repete.
        expect(view).toEqual(['*', slim, slim]);
        expect(mockSelects.filter(s => s[0] === 'cfg_units_assets_tags').every(s => s[1] === '*')).toBe(true);
    });
});
