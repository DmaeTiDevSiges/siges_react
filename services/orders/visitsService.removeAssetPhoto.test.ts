let row: any;
let updateError: any = null;
let failR2 = false;
const updates: any[] = [];
const deleted: string[][] = [];

jest.mock('../core/supabase', () => {
    const builder = () => {
        let isUpdate = false;
        const q: any = {
            select: () => q,
            update: (payload: any) => { isUpdate = true; updates.push(payload); return q; },
            eq: () => (isUpdate ? Promise.resolve({ error: updateError }) : q),
            single: async () => ({ data: row, error: null }),
        };
        return q;
    };
    return { supabase: { from: builder } };
});
jest.mock('../media/r2Service', () => ({
    r2Service: {
        deleteFiles: async (paths: string[]) => {
            if (failR2) throw new Error('negado');
            deleted.push(paths);
        },
    },
}));
jest.mock('../media/imageUtils', () => ({ addVariantToPath: (p: string, v: string) => `${p}.${v}`, getPublicImageUrl: jest.fn() }));
jest.mock('./ordersService', () => ({ ordersService: {} }));
jest.mock('./vehicleRentalService', () => ({ vehicleRentalService: {} }));

import { visitsService } from './visitsService';

const folder = 'companies/3/assets/9';

describe('removeOrderVisitAssetPhoto', () => {
    beforeEach(() => {
        row = { before_img_files_names: ['a.webp', 'b.webp'], before_img_file_path: folder };
        updateError = null;
        failR2 = false;
        updates.length = 0;
        deleted.length = 0;
        jest.spyOn(console, 'warn').mockImplementation(() => undefined);
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    it('tira a foto da lista e apaga do R2 a original e as variantes', async () => {
        await visitsService.removeOrderVisitAssetPhoto('5', 'before', 'a.webp');
        expect(updates[0].before_img_files_names).toEqual(['b.webp']);
        expect(deleted).toEqual([[`${folder}/a.webp`, `${folder}/a.webp.thumb`, `${folder}/a.webp.medium`]]);
    });

    it('não apaga do R2 se o banco falhar', async () => {
        updateError = new Error('rls');
        await expect(visitsService.removeOrderVisitAssetPhoto('5', 'before', 'a.webp')).rejects.toThrow('rls');
        expect(deleted).toEqual([]);
    });

    it('falha no R2 não impede a remoção', async () => {
        failR2 = true;
        await expect(visitsService.removeOrderVisitAssetPhoto('5', 'before', 'a.webp')).resolves.toBeUndefined();
        expect(updates).toHaveLength(1);
    });

    it('não apaga arquivo que não está na lista do relatório nem sem pasta gravada', async () => {
        await visitsService.removeOrderVisitAssetPhoto('5', 'before', 'outro.webp');
        row = { after_img_files_names: ['c.webp'], after_img_file_path: null };
        await visitsService.removeOrderVisitAssetPhoto('5', 'after', 'c.webp');
        expect(deleted).toEqual([]);
    });
});

describe('removeAssetFromOrderVisit', () => {
    beforeEach(() => {
        deleted.length = 0;
        failR2 = false;
    });

    it('apaga as fotos na pasta gravada (com /assets/), não no caminho antigo', async () => {
        row = {
            o_company_id: 3, asset_id: 9, ov_id: 1,
            before_img_files_names: ['a.webp'], before_img_file_path: 'companies/7/assets/9',
            after_img_files_names: ['z.webp'], after_img_file_path: null,
        };
        await visitsService.removeAssetFromOrderVisit('5').catch(() => undefined);
        expect(deleted[0][0]).toBe('companies/7/assets/9/a.webp');
        expect(deleted[1][0]).toBe('companies/3/assets/9/z.webp');
    });
});
