const mockCalls: unknown[][] = [];
let mockRows: unknown[] = [];

jest.mock('../core/supabase', () => ({
    supabase: {
        from: () => {
            const q: any = { then: (ok: any, fail: any) => Promise.resolve({ data: mockRows, error: null }).then(ok, fail) };
            for (const m of ['select', 'eq', 'neq', 'order', 'limit']) q[m] = (...a: unknown[]) => { mockCalls.push([m, ...a]); return q; };
            return q;
        },
    },
}));
jest.mock('../media/r2Service', () => ({ r2Service: {} }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: jest.fn() }));
jest.mock('../companies/companiesService', () => ({ companiesService: {} }));

import { assetTagsService } from './assetTagsService';

beforeEach(() => { mockCalls.length = 0; mockRows = []; });

describe('findUnitAssetTag', () => {
    it('procura o par na unidade, sem os excluídos', async () => {
        expect(await assetTagsService.findUnitAssetTag(13, 3, 4)).toBeNull();
        expect(mockCalls).toEqual(expect.arrayContaining([
            ['eq', 'unit_id', 13], ['eq', 'asset_tag_id', 3], ['eq', 'asset_tag_sub_id', 4], ['eq', 'is_deleted', false],
        ]));
        expect(mockCalls.some(c => c[0] === 'neq')).toBe(false);
    });
    it('na edição, ignora a própria linha', async () => {
        mockRows = [{ id: 20, is_active: false }];
        expect(await assetTagsService.findUnitAssetTag(13, 3, 4, 8)).toEqual({ id: 20, isActive: false });
        expect(mockCalls).toContainEqual(['neq', 'id', 8]);
    });
});
