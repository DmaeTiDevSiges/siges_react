const mockFrom = jest.fn();
const mockRpc = jest.fn();
jest.mock('../core/supabase', () => ({ supabase: { from: (t: string) => mockFrom(t), rpc: (...a: unknown[]) => mockRpc(...a) } }));
jest.mock('../users/usersService', () => ({ usersService: { getCurrentUser: jest.fn().mockResolvedValue({ id: '1', nameShort: 'Ana' }) } }));

import { purchasesService } from './purchasesService';

const insert = jest.fn().mockResolvedValue({ error: null });
const chain = (data: unknown) => {
    const q: any = { insert };
    q.select = jest.fn(() => q);
    q.eq = jest.fn(() => q);
    q.single = jest.fn().mockResolvedValue({ data, error: null });
    return q;
};

describe('purchasesService.completeMaterialPurchase', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        mockFrom.mockImplementation((t: string) => chain(t === 'materials'
            ? { code: 'R1', description: 'Rolamento' }
            : { material_id: 8, requester_user_id: 5 }));
        mockRpc.mockResolvedValue({ error: null });
    });

    it('envia almoxarifado, quantidade e valor à RPC e notifica com os valores confirmados', async () => {
        await purchasesService.completeMaterialPurchase('4', { warehouseId: '2', quantity: 8, unitPrice: 55 });
        expect(mockRpc).toHaveBeenCalledWith('fn_material_purchase_complete', { p_id: 4, p_warehouse_id: 2, p_quantity: 8, p_unit_price: 55 });
        expect(insert.mock.calls[0][0].body).toContain('Quantidade: 8');
        expect(insert.mock.calls[0][0].body).toMatch(/440,00/);
    });

    it('propaga o erro da RPC e não notifica', async () => {
        mockRpc.mockResolvedValue({ error: { message: 'Compra não está autorizada.' } });
        await expect(purchasesService.completeMaterialPurchase('4', { warehouseId: '2', quantity: 8, unitPrice: 55 }))
            .rejects.toMatchObject({ message: 'Compra não está autorizada.' });
        expect(insert).not.toHaveBeenCalled();
    });
});
