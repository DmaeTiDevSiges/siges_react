import { vehicleRentalService } from './vehicleRentalService';
import { supabase } from '../core/supabase';

jest.mock('../core/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('../media/r2Service', () => ({ r2Service: {} }));

type Row = { id: number; recorder_start: number; recorder_end: number; orders_visits: { ov_mask: string } };

/** Simula só os filtros que a consulta usa. */
const fakeQuery = (rows: Row[]) => {
    let result: any[] = rows;
    const q: any = {
        select: () => q,
        eq: () => q,
        neq: (col: string, v: number) => { result = result.filter(r => r[col] !== v); return q; },
        gt: (col: string, v: number) => { result = result.filter(r => r[col] > v); return q; },
        lt: (col: string, v: number) => { result = result.filter(r => r[col] < v); return q; },
        limit: () => q,
        then: (resolve: any) => resolve({ data: result, error: null }),
    };
    return q;
};

describe('findVehicleKmConflict', () => {
    beforeEach(() => {
        (supabase.from as jest.Mock).mockImplementation(() =>
            fakeQuery([{ id: 1, recorder_start: 1000, recorder_end: 1020, orders_visits: { ov_mask: 'V-1' } }]));
    });
    const find = (start: number | null, end: number | null) => vehicleRentalService.findVehicleKmConflict('5', '10', start, end);

    it.each([[1020, 1040], [980, 1000], [null, null], [0, 0], [1000, null], [null, 1020]])('livre: %s-%s', async (s, e) => {
        expect(await find(s, e)).toBeNull();
    });

    it.each([[1010, 1030], [990, 1050], [1010, null], [null, 1010], [1010, 0]])('ocupada: %s-%s', async (s, e) => {
        expect(await find(s, e)).toEqual({ start: 1000, end: 1020, visitMask: 'V-1' });
    });
});
