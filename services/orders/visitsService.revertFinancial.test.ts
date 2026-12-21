const rpc = jest.fn();
let row: any = null;
const calls: Array<[string, ...any[]]> = [];

jest.mock('../core/supabase', () => {
    const builder = (table: string) => {
        calls.push(['from', table]);
        const q: any = {
            select: (c: string) => { calls.push(['select', c]); return q; },
            eq: (c: string, v: any) => { calls.push(['eq', c, v]); return q; },
            maybeSingle: async () => ({ data: row, error: null }),
        };
        return q;
    };
    return { supabase: { from: builder, rpc: (...args: any[]) => rpc(...args) } };
});
jest.mock('../media/r2Service', () => ({ r2Service: {} }));
jest.mock('../media/imageUtils', () => ({ addVariantToPath: jest.fn(), getPublicImageUrl: jest.fn() }));
jest.mock('./ordersService', () => ({ ordersService: {} }));
jest.mock('./vehicleRentalService', () => ({ vehicleRentalService: {} }));

import { visitsService } from './visitsService';

beforeEach(() => {
    rpc.mockReset();
    row = null;
    calls.length = 0;
});

describe('revertVisitFinancialApproval', () => {
    it('chama a função de estorno com o id numérico e o motivo', async () => {
        rpc.mockResolvedValue({ data: null, error: null });
        await expect(visitsService.revertVisitFinancialApproval('42', 'valor errado')).resolves.toBeUndefined();
        expect(rpc).toHaveBeenCalledWith('fc_visit_costs_revert', { p_ov_id: 42, p_reason: 'valor errado' });
    });

    it('repassa a mensagem de recusa do banco', async () => {
        const msg = 'Só o gestor do contrato ou o administrador pode estornar a aprovação.';
        rpc.mockResolvedValue({ data: null, error: { message: msg } });
        await expect(visitsService.revertVisitFinancialApproval('42', 'x')).rejects.toThrow(msg);
    });
});

describe('getVisitCostsRevert', () => {
    it('devolve o último estorno da visita', async () => {
        row = { ov_costs_reverted_at: '2026-12-21 09:00:00', ov_costs_reverted_user_id: 7, ov_costs_reverted_reason: 'valor errado' };
        await expect(visitsService.getVisitCostsRevert('42')).resolves.toEqual({
            revertedAt: '2026-12-21 09:00:00',
            revertedUserId: '7',
            reason: 'valor errado',
        });
        expect(calls).toContainEqual(['from', 'orders_visits']);
    });

    it('null quando a visita nunca foi estornada', async () => {
        row = { ov_costs_reverted_at: null, ov_costs_reverted_user_id: null, ov_costs_reverted_reason: null };
        await expect(visitsService.getVisitCostsRevert('42')).resolves.toBeNull();
    });
});
