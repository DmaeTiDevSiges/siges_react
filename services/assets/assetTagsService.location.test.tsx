/** .tsx: o serviço usa import.meta, que só o projeto "ui" do Jest transforma. */
const mockWrites: any[] = [];
jest.mock('../core/supabase', () => ({
    supabase: {
        from: () => {
            const q: any = {
                select: () => q, eq: () => q, single: () => q,
                insert: (p: any) => { mockWrites.push(p); return q; },
                update: (p: any) => { mockWrites.push(p); return q; },
                then: (ok: any, fail: any) => Promise.resolve({ data: { id: 1 }, error: null }).then(ok, fail),
            };
            return q;
        },
    },
}));

import { assetTagsService } from './assetTagsService';

beforeEach(() => { mockWrites.length = 0; });

describe('localização da posição', () => {
    it('create grava latitude e longitude, inclusive zero', async () => {
        await assetTagsService.createUnitAssetTag({ unitId: 1, assetTagId: 2, latitude: -29.9, longitude: 0 });
        expect(mockWrites[0]).toMatchObject({ latitude: -29.9, longitude: 0 });
    });

    it('create sem localização grava null nas duas', async () => {
        await assetTagsService.createUnitAssetTag({ unitId: 1, assetTagId: 2 });
        expect(mockWrites[0]).toMatchObject({ latitude: null, longitude: null });
    });

    it('update com null remove', async () => {
        await assetTagsService.updateUnitAssetTag(9, { latitude: null, longitude: null });
        expect(mockWrites[0]).toMatchObject({ latitude: null, longitude: null });
    });

    it('grava o endereço; vazio vira null', async () => {
        await assetTagsService.createUnitAssetTag({ unitId: 1, assetTagId: 2, address: 'Rua A, 10' });
        await assetTagsService.updateUnitAssetTag(9, { address: null });
        expect(mockWrites[0]).toMatchObject({ address: 'Rua A, 10' });
        expect(mockWrites[1]).toMatchObject({ address: null });
    });

    it('update sem os campos não os envia', async () => {
        await assetTagsService.updateUnitAssetTag(9, { isActive: true });
        expect(mockWrites[0]).not.toHaveProperty('latitude');
        expect(mockWrites[0]).not.toHaveProperty('longitude');
        expect(mockWrites[0]).not.toHaveProperty('address');
    });
});
