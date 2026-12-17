import { vehicleRentalService } from './vehicleRentalService';
import { supabase } from '../core/supabase';

jest.mock('../core/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('../media/r2Service', () => ({ r2Service: {} }));

/** Aplica os filtros usados pelas consultas; `or` fica a cargo do teste (contratos: end_date). */
const fakeQuery = (rows: any[]) => {
    let result = rows;
    const q: any = {
        select: () => q,
        order: () => q,
        or: (expr: string) => {
            const end = expr.match(/^end_date\.is\.null,end_date\.gte\.(.+)$/);
            if (end) result = result.filter(r => r.end_date == null || r.end_date >= end[1]);
            return q;
        },
        in: (c: string, v: any[]) => { result = result.filter(r => v.includes(r[c])); return q; },
        eq: (c: string, v: any) => { result = result.filter(r => r[c] === v); return q; },
        gt: (c: string, v: number) => { result = result.filter(r => r[c] > v); return q; },
        lte: (c: string, v: any) => { result = result.filter(r => r[c] <= v); return q; },
        range: (a: number, b: number) => { result = result.slice(a, b + 1); return q; },
        then: (resolve: any) => resolve({ data: result.slice(0, 1000), error: null }),
    };
    return q;
};

const useTables = (tables: Record<string, any[]>) =>
    (supabase.from as jest.Mock).mockImplementation((t: string) => fakeQuery(tables[t] || []));
const callsTo = (table: string) => (supabase.from as jest.Mock).mock.calls.filter(c => c[0] === table).length;

beforeEach(() => jest.clearAllMocks());

describe('getContractMonthlyValues', () => {
    const c = (id: number, vehicle_id: number, monthly_value: number, start_date: string, end_date: string | null = null, extra = {}) =>
        ({ id, vehicle_id, monthly_value, start_date, end_date, active: true, is_deleted: false, ...extra });

    it('uma consulta para todos, com a mesma regra de fc_vehicle_rental_contract', async () => {
        useTables({
            cfg_vehicles_rentals_contracts: [
                c(1, 1, 100, '2026-01-01'),
                c(2, 1, 200, '2026-12-10'),                 // começa no mês: mais recente vence
                c(3, 2, 300, '2026-05-01'),
                c(4, 2, 400, '2026-05-01'),                 // empate: maior id
                c(5, 3, 500, '2026-01-01', '2026-11-30'),   // encerrado antes
                c(6, 4, 600, '2027-01-01'),                 // futuro
                c(7, 5, 700, '2026-01-01', null, { active: false }),
                c(8, 6, 800, '2026-01-01', '2026-12-01'),   // vigente só no 1º dia
                c(9, 7, 900, '2026-12-31'),                 // começa no último dia
            ],
        });
        expect(await vehicleRentalService.getContractMonthlyValues(['1', '2', '3', '4', '5', '6', '7'], '2026-12-01'))
            .toEqual({ '1': 200, '2': 400, '6': 800, '7': 900 });
        expect(supabase.from).toHaveBeenCalledTimes(1);
        expect(supabase.rpc).not.toHaveBeenCalled();
    });

    it('sem veículos não consulta', async () => {
        expect(await vehicleRentalService.getContractMonthlyValues([], '2026-12-01')).toEqual({});
        expect(supabase.from).not.toHaveBeenCalled();
    });
});

describe('getMonthOdometerGaps', () => {
    it('busca os rateios de todas as competências juntas, sem perder linhas além de 1000', async () => {
        const periods = Array.from({ length: 34 }, (_, i) => ({ id: i + 1, reference_month: '2026-12-01' }));
        const allocations = Array.from({ length: 1500 }, (_, i) => ({ id: i + 1, period_id: (i % 34) + 1, ovv_id: i + 1 }));
        const line = (id: number, recorder_start: number, recorder_end: number) =>
            ({ id, ov_id: id, vehicle_id: 1, cost_type: 'rate', is_deleted: false, amount: 10, recorder_start, recorder_end });
        useTables({
            vehicles_rentals_periods: periods,
            vehicles_rentals_allocations: allocations,
            orders_visits_vehicles: [line(1, 100, 110), line(1500, 116, 126)],
        });
        expect(await vehicleRentalService.getMonthOdometerGaps('2026-12-01')).toEqual({ '1': 6 });
        expect(callsTo('vehicles_rentals_allocations')).toBe(2);
    });
});
