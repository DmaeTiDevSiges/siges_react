const mockRows = [{
    id: 9, o_id: 5, o_unit_description: 'EBAP 11B', o_asset_tag_id: 3, o_asset_tag_sub_id: 4,
    o_asset_tag_description: 'BOMBEAMENTO', o_asset_tag_sub_description: 'GMB 01',
}];

jest.mock('../core/supabase', () => {
    const query: any = { select: () => query, eq: () => query, or: () => query, order: async () => ({ data: mockRows, error: null }) };
    return { supabase: { from: () => query } };
});

import { companiesService } from './companiesService';

it('visitas do mapa trazem setor e posição', async () => {
    const [visit] = await companiesService.getTodayVisitsByCompany('1');
    expect(visit).toMatchObject({
        assetTagId: '3', assetTagSubId: '4', assetTagDescription: 'BOMBEAMENTO', assetTagSubDescription: 'GMB 01',
    });
});
