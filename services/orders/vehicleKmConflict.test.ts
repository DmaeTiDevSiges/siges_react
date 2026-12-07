import { vehicleRentalService } from './vehicleRentalService';
import { supabase } from '../core/supabase';

jest.mock('../core/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('../media/r2Service', () => ({ r2Service: {} }));

type Row = { id: number; ov_id: number; recorder_start: number; recorder_end: number };

/** Simula só os filtros que a consulta usa. */
const fakeQuery = (rows: Row[]) => {
    let result: any[] = rows;
    const q: any = {
        // Não há FK ov_id -> orders_visits: um embed falha no PostgREST.
        select: (cols: string) => { if (cols.includes('orders_visits')) throw new Error('PGRST200'); return q; },
        in: (col: string, v: number[]) => { result = result.filter(r => v.includes(r[col])); return q; },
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
        (supabase.from as jest.Mock).mockImplementation((table: string) => fakeQuery((table === 'orders_visits'
            ? [{ id: 7, ov_mask: 'V-1' }]
            : [{ id: 1, ov_id: 7, recorder_start: 1000, recorder_end: 1020 }]) as any));
    });
    const find = (start: number | null, end: number | null) => vehicleRentalService.findVehicleKmConflict('5', '10', start, end);

    it.each([[1020, 1040], [980, 1000], [null, null], [0, 0], [1000, null], [null, 1020]])('livre: %s-%s', async (s, e) => {
        expect(await find(s, e)).toBeNull();
    });

    it.each([[1010, 1030], [990, 1050], [1010, null], [null, 1010], [1010, 0]])('ocupada: %s-%s', async (s, e) => {
        expect(await find(s, e)).toEqual({ start: 1000, end: 1020, visitMask: 'V-1' });
    });
});
