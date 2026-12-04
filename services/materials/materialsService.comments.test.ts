const mockFrom = jest.fn();
jest.mock('../core/supabase', () => ({ supabase: { from: (t: string) => mockFrom(t) } }));
jest.mock('../users/usersService', () => ({ usersService: {} }));
jest.mock('../media/r2Service', () => ({ r2Service: {} }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: jest.fn() }));

import { materialsService } from './materialsService';

const chain = (result: { data?: unknown; error?: unknown }) => {
    const q: any = { then: (ok: any, fail: any) => Promise.resolve({ data: null, error: null, ...result }).then(ok, fail) };
    for (const n of ['select', 'update', 'eq']) q[n] = jest.fn(() => q);
    return q;
};

describe('materialsService - observações do material', () => {
    beforeEach(() => mockFrom.mockReset());

    it('lê comments da tabela (a view não traz a coluna)', async () => {
        const view = chain({ data: [{ id: 4, ova_id: 3 }, { id: 5, ova_id: 3 }] });
        const table = chain({ data: [{ id: 4, comments: 'NF 123 - Fornecedor X' }] });
        mockFrom.mockImplementation((t: string) => (t.startsWith('v_') ? view : table));
        const list = await materialsService.getOrderVisitAssetMaterials('3');
        expect(list.map(m => m.comments)).toEqual(['NF 123 - Fornecedor X', '']);
    });

    it('grava o texto sem espaços nas pontas; vazio vira null', async () => {
        const table = chain({});
        mockFrom.mockReturnValue(table);
        await materialsService.updateMaterialInAsset('4', { comments: '  NF 9  ' });
        await materialsService.updateMaterialInAsset('4', { comments: '   ' });
        expect(table.update.mock.calls.map((c: any[]) => c[0].comments)).toEqual(['NF 9', null]);
    });
});
