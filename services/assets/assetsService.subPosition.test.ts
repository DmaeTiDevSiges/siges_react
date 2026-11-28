const mockWrites: { table: string; op: 'insert' | 'update'; payload: any }[] = [];
let mockRow: any = {};

jest.mock('../core/supabase', () => ({
    supabase: {
        from: (table: string) => {
            const result = () => {
                if (table === 'cfg_units_assets_tags') return { data: { asset_tag_id: 3, asset_tag_sub_id: 4 }, error: null };
                if (table === 'v_assets') return { data: mockRow, error: null };
                return { data: { id: 10 }, error: null };
            };
            const write = (op: 'insert' | 'update') => (payload: any) => { mockWrites.push({ table, op, payload }); return q; };
            const q: any = {
                select: () => q, eq: () => q, single: () => q, maybeSingle: () => q, order: () => q, limit: () => q,
                insert: write('insert'), update: write('update'),
                then: (ok: any, fail: any) => Promise.resolve(result()).then(ok, fail),
            };
            return q;
        },
    },
}));
jest.mock('../media/r2Service', () => ({ r2Service: {} }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: jest.fn() }));
jest.mock('./assetAttributesService', () => ({ assetAttributesService: { getAssetAttributeValues: async () => ({}), saveAssetAttributeValues: async () => {} } }));

import { assetsService } from './assetsService';

const written = (op: 'insert' | 'update') => mockWrites.find(w => w.table === 'assets' && w.op === op)?.payload;

beforeEach(() => { mockWrites.length = 0; mockRow = {}; jest.restoreAllMocks(); });

describe('assetsService — sub posição', () => {
    const update = async (changes: Record<string, unknown>) => {
        jest.spyOn(assetsService, 'getAssetById').mockResolvedValue(null);
        await assetsService.updateAsset('1', changes);
        return written('update');
    };

    it('grava a sub posição escolhida', async () => {
        expect(await update({ tagSubPositionId: '2' })).toMatchObject({ tag_sub_position_id: 2 });
    });

    it('vazio limpa a sub posição', async () => {
        expect(await update({ tagSubPositionId: '' })).toMatchObject({ tag_sub_position_id: null });
    });

    it('atualização parcial (foto) não mexe na sub posição', async () => {
        expect(await update({ imgFileName: 'a.webp' })).not.toHaveProperty('tag_sub_position_id');
    });

    const create = async (asset: Record<string, unknown>) => {
        jest.spyOn(assetsService, 'resolveAssetCompanyId').mockResolvedValue(1);
        jest.spyOn(assetsService, 'getAssetById').mockResolvedValue(null);
        await assetsService.createAsset(asset);
        return written('insert');
    };

    it('inclui com a sub posição quando há Setor / Posição', async () => {
        expect(await create({ unitAssetTagId: '8', tagSubPositionId: '2' })).toMatchObject({ tag_sub_position_id: 2 });
    });

    it('inclui sem sub posição quando não há Setor / Posição', async () => {
        expect(await create({ tagSubPositionId: '2' })).toMatchObject({ tag_sub_position_id: null });
    });

    it('lê id, código e descrição no detalhe', async () => {
        mockRow = { id: 1, tag_sub_position_id: 2, tag_sub_position_code: 'SUC', tag_sub_position_description: 'Sucção' };
        const asset = await assetsService.getAssetById('1');
        expect(asset).toMatchObject({ tagSubPositionId: '2', tagSubPositionCode: 'SUC', tagSubPositionDescription: 'Sucção' });
    });
});
