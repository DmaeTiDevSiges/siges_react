/** cfg_assets_tags_subs não tem parent_id no banco: usar a coluna derruba a consulta (42703). */
const mockCalls: [string, unknown[]][] = [];
jest.mock('../core/supabase', () => {
    const query: Record<string, unknown> = {};
    for (const name of ['select', 'eq', 'ilike', 'order', 'insert', 'update', 'single']) {
        query[name] = (...args: unknown[]) => { mockCalls.push([name, args]); return query; };
    }
    query.then = (resolve: (v: unknown) => void) => resolve({
        data: Object.assign([{ id: 4, code: 'B01', description: 'B01', is_available: true }], { id: 4 }), error: null,
    });
    return { supabase: { from: () => query } };
});
jest.mock('../media/r2Service', () => ({ r2Service: {} }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: () => null }));
jest.mock('../companies/companiesService', () => ({ companiesService: {} }));

import { assetTagsService } from './assetTagsService';

beforeEach(() => { mockCalls.length = 0; });

it('lista, cria e altera posição sem usar parent_id', async () => {
    expect(await assetTagsService.getAssetTagSubs('active')).toEqual([{ id: '4', code: 'B01', description: 'B01', isAvailable: true }]);
    await assetTagsService.createAssetTagSub({ code: 'X', description: 'X', isAvailable: true });
    await assetTagsService.updateAssetTagSub('4', { code: 'X', description: 'X', isAvailable: true });
    expect(mockCalls.map(([name]) => name)).toEqual(expect.arrayContaining(['insert', 'update']));
    expect(JSON.stringify(mockCalls)).not.toContain('parent_id');
});
