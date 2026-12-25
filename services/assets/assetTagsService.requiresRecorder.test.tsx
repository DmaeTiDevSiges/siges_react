const mockWrites: any[] = [];
let mockRows: any = [];

jest.mock('../core/supabase', () => ({
    supabase: {
        from: () => {
            const write = (payload: any) => { mockWrites.push(payload); return q; };
            const q: any = {
                select: () => q, eq: () => q, ilike: () => q, order: () => q, single: () => q,
                insert: write, update: write,
                then: (ok: any, fail: any) => Promise.resolve({ data: mockRows, error: null }).then(ok, fail),
            };
            return q;
        },
    },
}));
jest.mock('../media/r2Service', () => ({ r2Service: {} }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: jest.fn() }));
jest.mock('../companies/companiesService', () => ({ companiesService: {} }));

import { assetTagsService } from './assetTagsService';

const position = { parentId: '3', code: 'POS01', description: 'Bomba', isAvailable: true };

beforeEach(() => { mockWrites.length = 0; mockRows = { id: 1 }; });

describe('posição — leitura do registrador', () => {
    it('lê a marcação; sem a coluna vale opcional', async () => {
        mockRows = [{ id: 1, requires_recorder: true }, { id: 2 }];
        expect((await assetTagsService.getAssetTagSubs()).map(s => s.requiresRecorder)).toEqual([true, false]);
    });

    it('inclui e altera a marcação', async () => {
        await assetTagsService.createAssetTagSub({ ...position, requiresRecorder: true });
        await assetTagsService.updateAssetTagSub('1', { requiresRecorder: false });
        expect(mockWrites.map(w => w.requires_recorder)).toEqual([true, false]);
    });

    it('ligar/desligar a situação pela lista não mexe na marcação', async () => {
        await assetTagsService.updateAssetTagSub('1', { isAvailable: false });
        expect(mockWrites[0]).not.toHaveProperty('requires_recorder');
    });
});
