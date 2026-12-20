let releaseR2: () => void;
let r2Gate: Promise<void>;
let failR2 = false;
const deleted: string[] = [];

jest.mock('../core/supabase', () => {
    const visit = { id: 7, o_id: null, ov_status_id: 2, ov_ended_at: '2026-01-01 10:00:00', is_deleted: false };
    const builder = (table: string) => {
        let columns = '';
        const q: any = {
            select: (c: string) => { columns = c; return q; },
            update: () => q,
            eq: () => q,
            in: () => q,
            or: () => q,
            maybeSingle: async () => ({
                data: columns.startsWith('ov_signature')
                    ? { ov_signature_leader_path: 'signatures/visits/7', ov_signature_leader_name: 'a.png' }
                    : visit,
                error: null,
            }),
            then: (ok: any, ko: any) => Promise.resolve({ data: [], count: 0, error: null }).then(ok, ko),
        };
        return q;
    };
    return { supabase: { from: builder } };
});
jest.mock('../media/r2Service', () => ({
    r2Service: {
        trashFiles: async (paths: string[]) => {
            await r2Gate;
            if (failR2) throw new Error('negado');
            deleted.push(...paths);
        },
    },
}));
jest.mock('../media/imageUtils', () => ({ addVariantToPath: (p: string, v: string) => `${p}.${v}`, getPublicImageUrl: jest.fn() }));
jest.mock('./ordersService', () => ({ ordersService: {} }));
jest.mock('./vehicleRentalService', () => ({ vehicleRentalService: {} }));

import { visitsService } from './visitsService';

const admin = { id: '1', isAdminSuper: true } as any;

describe('deleteOrderVisit', () => {
    beforeEach(() => {
        deleted.length = 0;
        failR2 = false;
        r2Gate = new Promise<void>(resolve => { releaseR2 = resolve; });
    });

    it('conclui sem esperar a limpeza dos arquivos no R2', async () => {
        const { filesCleanup } = await visitsService.deleteOrderVisit('7', admin);
        expect(deleted).toEqual([]);
        releaseR2();
        await expect(filesCleanup).resolves.toBe(0);
        expect(deleted).toEqual(['signatures/visits/7/a.png']);
    });

    it('informa depois quantos arquivos não foram apagados', async () => {
        failR2 = true;
        const { filesCleanup } = await visitsService.deleteOrderVisit('7', admin);
        releaseR2();
        await expect(filesCleanup).resolves.toBe(1);
    });
});
