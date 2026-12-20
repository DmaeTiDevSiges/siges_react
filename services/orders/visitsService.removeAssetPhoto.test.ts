let row: any;
let rows: any[] = [];
let covers: any[] = [];
let coverError: any = null;
let updateError: any = null;
let failR2 = false;
const updates: any[] = [];
const deleted: string[][] = [];

jest.mock('../core/supabase', () => {
    const builder = (table: string) => {
        let isUpdate = false;
        const result = () => {
            if (table === 'assets') return { data: covers, error: coverError };
            if (table === 'orders_visits') return { data: {}, error: null };
            return { data: rows, error: null };
        };
        const q: any = {
            select: () => q,
            update: (payload: any) => { isUpdate = true; updates.push(payload); return q; },
            eq: () => (isUpdate ? Promise.resolve({ error: updateError }) : q),
            in: () => q,
            single: async () => ({ data: row, error: null }),
            maybeSingle: async () => result(),
            then: (ok: any, ko: any) => Promise.resolve(result()).then(ok, ko),
        };
        return q;
    };
    return { supabase: { from: builder } };
});
jest.mock('../media/r2Service', () => ({
    r2Service: {
        trashFiles: async (paths: string[]) => {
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

beforeEach(() => {
    rows = [];
    covers = [];
    coverError = null;
    updateError = null;
    failR2 = false;
    updates.length = 0;
    deleted.length = 0;
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('removeOrderVisitAssetPhoto', () => {
    beforeEach(() => {
        row = { before_img_files_names: ['a.webp', 'b.webp'], before_img_file_path: folder };
    });

    it('tira a foto da lista e move para a lixeira do R2 a original e as variantes', async () => {
        await visitsService.removeOrderVisitAssetPhoto('5', 'before', 'a.webp');
        expect(updates[0].before_img_files_names).toEqual(['b.webp']);
        expect(deleted).toEqual([[`${folder}/a.webp`, `${folder}/a.webp.thumb`, `${folder}/a.webp.medium`]]);
    });

    it('não apaga do R2 a foto que é capa de um ativo', async () => {
        covers = [{ img_file_name: 'a.webp' }];
        await visitsService.removeOrderVisitAssetPhoto('5', 'before', 'a.webp');
        expect(updates[0].before_img_files_names).toEqual(['b.webp']);
        expect(deleted).toEqual([]);
    });

    it('se não der para conferir as capas, mantém o arquivo', async () => {
        coverError = new Error('rls');
        await visitsService.removeOrderVisitAssetPhoto('5', 'before', 'a.webp');
        expect(updates).toHaveLength(1);
        expect(deleted).toEqual([]);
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
    it('apaga as fotos na pasta gravada (com /assets/), menos a capa do ativo', async () => {
        row = {
            o_company_id: 3, asset_id: 9, ov_id: 1,
            before_img_files_names: ['a.webp', 'capa.webp'], before_img_file_path: 'companies/7/assets/9',
            after_img_files_names: ['z.webp'], after_img_file_path: null,
        };
        covers = [{ img_file_name: 'capa.webp' }];
        await visitsService.removeAssetFromOrderVisit('5').catch(() => undefined);
        expect(deleted[0]).toEqual(['companies/7/assets/9/a.webp', 'companies/7/assets/9/a.webp.thumb', 'companies/7/assets/9/a.webp.medium']);
        expect(deleted[1][0]).toBe('companies/3/assets/9/z.webp');
    });
});

describe('collectVisitFilePaths (exclusão da visita)', () => {
    it('não inclui as fotos do relatório que são capa de ativo', async () => {
        rows = [{ before_img_file_path: folder, before_img_files_names: ['a.webp', 'capa.webp'], after_img_file_path: null, after_img_files_names: null }];
        covers = [{ img_file_path: folder, img_file_name: 'capa.webp' }];
        const paths = await visitsService.collectVisitFilePaths(1, []);
        expect(paths).toContain(`${folder}/a.webp`);
        expect(paths.some(p => p.includes('capa.webp'))).toBe(false);
    });

    it('se não der para conferir as capas, não devolve nada para apagar', async () => {
        rows = [{ before_img_file_path: folder, before_img_files_names: ['a.webp'] }];
        coverError = new Error('rls');
        await expect(visitsService.collectVisitFilePaths(1, [])).rejects.toThrow('rls');
    });
});
