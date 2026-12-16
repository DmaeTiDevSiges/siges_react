const eqCalls: Array<[string, unknown]> = [];
let fromCalls = 0;

jest.mock('../core/supabase', () => ({
    supabase: {
        from: () => {
            fromCalls++;
            const q: any = {
                select: () => q,
                eq: (col: string, val: unknown) => { eqCalls.push([col, val]); return q; },
                order: async () => ({ data: [{ id: 1, description: 'Strada', plates: 'AAA1111', company_id: 8 }], error: null }),
            };
            return q;
        },
    },
}));

import { vehiclesService } from './vehiclesService';

describe('vehiclesService.getVehicles', () => {
    beforeEach(() => { eqCalls.length = 0; fromCalls = 0; });

    it('com empresa filtra por company_id numérico', async () => {
        await vehiclesService.getVehicles('8');
        expect(eqCalls).toContainEqual(['company_id', 8]);
    });
    it('sem empresa não filtra por company_id', async () => {
        await vehiclesService.getVehicles();
        expect(eqCalls.some(([c]) => c === 'company_id')).toBe(false);
    });
    it("com 'none' devolve vazio sem consultar", async () => {
        expect(await vehiclesService.getVehicles('none')).toEqual([]);
        expect(fromCalls).toBe(0);
    });
});
