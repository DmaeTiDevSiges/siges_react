const mockWrites: any[] = [];

jest.mock('../core/supabase', () => ({
    supabase: {
        from: () => {
            const write = (payload: any) => { mockWrites.push(payload); return q; };
            const q: any = {
                select: () => q, eq: () => q, single: () => q, insert: write, update: write,
                then: (ok: any, fail: any) => Promise.resolve({ data: { id: 1 }, error: null }).then(ok, fail),
            };
            return q;
        },
    },
}));
jest.mock('../media/r2Service', () => ({ r2Service: {} }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: jest.fn() }));
jest.mock('../companies/companiesService', () => ({ companiesService: {} }));

import { assetTagsService } from './assetTagsService';

beforeEach(() => { mockWrites.length = 0; });

describe('setor da unidade — registrador obrigatório', () => {
    it('inclui com a marcação; sem informar nasce opcional', async () => {
        await assetTagsService.createUnitAssetTag({ unitId: 1, assetTagId: 3, requiresRecorder: true });
        await assetTagsService.createUnitAssetTag({ unitId: 1, assetTagId: 3 });
        expect(mockWrites.map(w => w.requires_recorder)).toEqual([true, false]);
    });

    it('altera a marcação; outras alterações não mexem nela', async () => {
        await assetTagsService.updateUnitAssetTag(8, { requiresRecorder: false });
        await assetTagsService.updateUnitAssetTag(8, { isActive: true });
        expect(mockWrites[0]).toMatchObject({ requires_recorder: false });
        expect(mockWrites[1]).not.toHaveProperty('requires_recorder');
    });
});
