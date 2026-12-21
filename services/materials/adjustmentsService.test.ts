const mockFrom = jest.fn();
const mockRpc = jest.fn();
jest.mock('../core/supabase', () => ({ supabase: { from: (t: string) => mockFrom(t), rpc: (...a: unknown[]) => mockRpc(...a) } }));
const mockUser = jest.fn();
jest.mock('../users/usersService', () => ({ usersService: { getCurrentUser: () => mockUser() } }));

import { adjustmentsService } from './adjustmentsService';

describe('adjustmentsService', () => {
    beforeEach(() => { jest.clearAllMocks(); mockUser.mockResolvedValue({ id: '1', companyId: '7' }); jest.spyOn(console, 'error').mockImplementation(() => undefined); });

    it('envia em snake_case e com a justificativa sem espaços nas pontas', async () => {
        mockRpc.mockResolvedValue({ data: 12, error: null });
        await expect(adjustmentsService.adjustMaterialStock({ type: 'out', warehouseId: '2', materialId: '8', quantity: 1.5, reason: 'loss', justification: '  quebrou ', requestKey: 'k-1' })).resolves.toBe('12');
        expect(mockRpc).toHaveBeenCalledWith('fn_material_adjust', { p: { type: 'out', warehouse_id: 2, material_id: 8, quantity: 1.5, unit_price: null, invoice_item_id: null, reason: 'loss', justification: 'quebrou', request_key: 'k-1' } });
    });

    it('o erro do banco chega com a mensagem', async () => {
        mockRpc.mockResolvedValue({ data: null, error: { message: 'Saldo insuficiente no almoxarifado.' } });
        await expect(adjustmentsService.adjustMaterialStock({ type: 'out', warehouseId: '2', materialId: '8', quantity: 99, reason: 'loss', justification: 'x', requestKey: 'k-2' }))
            .rejects.toThrow('Saldo insuficiente no almoxarifado.');
    });

    it('lista os ajustes no formato do extrato', async () => {
        const rows = [
            { id: 1, type: 'out', warehouse_id: 2, quantity: 2, reason: 'breakage', justification: 'caiu', created_at: '2026-12-05T10:00:00', old_price: null, new_price: null, source: null, user: { name_short: 'Ana' } },
            { id: 2, type: 'price', warehouse_id: 2, quantity: 8, reason: 'typo', justification: 'preço', created_at: '2026-12-05T11:00:00', old_price: 55.9, new_price: 50.9, source: { invoice: { id: 5, number: '123', is_opening: false, is_adjustment: false } }, user: null },
        ];
        const q: any = { then: (ok: any) => Promise.resolve({ data: rows, error: null }).then(ok) };
        for (const n of ['select', 'eq', 'order']) q[n] = jest.fn(() => q);
        mockFrom.mockReturnValue(q);
        const list = await adjustmentsService.getMaterialAdjustments('8');
        expect(list[0]).toMatchObject({ id: '1', kind: 'adjust_out', quantity: 2, reason: 'breakage', userName: 'Ana', warehouseId: '2', invoiceNumber: '' });
        expect(list[1]).toMatchObject({ kind: 'price', unitPrice: 50.9, oldPrice: 55.9, invoiceNumber: '123', invoiceId: '5' });
    });
});
