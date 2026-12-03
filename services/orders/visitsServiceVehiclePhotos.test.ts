const deleted: string[] = [];
const uploaded: string[] = [];
let result: { data: any[] | null; error: any };

jest.mock('../core/supabase', () => ({
    supabase: {
        from: (table: string) => ({
            delete: () => ({ eq: () => ({ select: async () => result }) }),
            select: () => ({ eq: () => ({ single: async () => ({ data: table === 'vehicles' ? { company_id: 3 } : { vehicle_id: 5 }, error: null }) }) }),
            update: () => ({ eq: async () => ({ error: null }) }),
        }),
    },
}));
jest.mock('../media/r2Service', () => ({
    r2Service: {
        deleteFiles: async (paths: string[]) => { deleted.push(...paths); },
        uploadImageWithVariants: async (_f: unknown, path: string) => { uploaded.push(path); return { filename: 'a.webp' }; },
    },
}));

jest.mock('../media/imageUtils', () => ({ addVariantToPath: (p: string, v: string) => `${p}.${v}`, getPublicImageUrl: jest.fn() }));
jest.mock('./ordersService', () => ({ ordersService: {} }));
jest.mock('./vehicleRentalService', () => ({ vehicleRentalService: {} }));

import { visitsService } from './visitsService';

describe('removeVehicleFromOrderVisit', () => {
    beforeEach(() => { deleted.length = 0; });

    it('apaga as fotos do odômetro e suas variantes', async () => {
        result = {
            data: [{ odometer_start_img_path: 'vehicles/5/odometer', odometer_start_img_name: 'a.webp', odometer_end_img_name: null }],
            error: null,
        };
        await visitsService.removeVehicleFromOrderVisit('9');
        expect(deleted).toHaveLength(3);
        expect(deleted[0]).toBe('vehicles/5/odometer/a.webp');
    });

    it('não apaga nada se a exclusão falhar', async () => {
        result = { data: null, error: new Error('negado') };
        await expect(visitsService.removeVehicleFromOrderVisit('9')).rejects.toThrow('negado');
        expect(deleted).toEqual([]);
    });
});

describe('uploadVehicleOdometerPhoto', () => {
    it('grava dentro de uma área aceita pelo Worker de arquivos', async () => {
        const res = await visitsService.uploadVehicleOdometerPhoto('9', 'initial', {} as Blob, null, { fileName: 'a.webp' });
        expect(res.path).toBe('companies/3/vehicles/5/odometer');
        expect(uploaded).toEqual(['companies/3/vehicles/5/odometer/a.webp']);
    });
});
