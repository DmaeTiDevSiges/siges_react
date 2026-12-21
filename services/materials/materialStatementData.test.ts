const mockFrom = jest.fn();
const mockRpc = jest.fn();
const mockUser = jest.fn();
jest.mock('../core/supabase', () => ({ supabase: { from: (t: string) => mockFrom(t), rpc: (...a: unknown[]) => mockRpc(...a) } }));
jest.mock('../users/usersService', () => ({ usersService: { getCurrentUser: () => mockUser() } }));
jest.mock('../media/r2Service', () => ({ uploadFile: jest.fn(), deleteFile: jest.fn() }));

import { invoicesService } from './invoicesService';
import { adjustmentsService } from './adjustmentsService';

const data = {
    lots: [{ id: 3, material_id: 8, quantity: 10, unit_price: 5, balance: 4, invoice: { id: 9, number: '321', issued_at: '2026-12-01', is_opening: false, is_adjustment: false, status: 'finalized', warehouse_id: 2, supplier: { name: 'Sul' }, warehouse: { description: 'Central' } } }],
    entries: [{ quantity: 10, unit_price: 5, invoice: { id: 9, number: '321', issued_at: '2026-12-01', is_opening: false, status: 'finalized', warehouse_id: 2 } }],
    uses: [],
    adjustments: [{ id: 1, type: 'out', warehouse_id: 2, quantity: 1, reason: 'loss', justification: 'x', created_at: '2026-12-05T10:00:00', old_price: null, new_price: null, source: null, user: { name_short: 'Ana' } }],
};

beforeEach(() => {
    jest.clearAllMocks();
    mockRpc.mockResolvedValue({ data, error: null });
});

describe('extrato de material para a empresa 1', () => {
    it('usuário da empresa 1 lê lotes, extrato e ajustes pela função do banco', async () => {
        mockUser.mockResolvedValue({ id: '5', companyId: '1' });
        const [lot] = await invoicesService.getMaterialLots('8');
        const [entry] = await invoicesService.getMaterialStatement('8');
        const [adjust] = await adjustmentsService.getMaterialAdjustments('8');
        expect(mockRpc).toHaveBeenCalledWith('fn_material_statement_data', { p_material_id: 8 });
        expect(mockFrom).not.toHaveBeenCalled();
        expect(lot).toMatchObject({ balance: 4, invoiceNumber: '321', supplierName: 'Sul', warehouseName: 'Central', warehouseId: '2', invoiceId: '9' });
        expect(entry).toMatchObject({ kind: 'entry', quantity: 10, warehouseId: '2', invoiceNumber: '321' });
        expect(adjust).toMatchObject({ kind: 'adjust_out', userName: 'Ana', warehouseId: '2' });
    });

    it('usuário de outra empresa segue pelas consultas com RLS', async () => {
        mockUser.mockResolvedValue({ id: '5', companyId: '7' });
        const q: any = { then: (ok: any) => Promise.resolve({ data: [], error: null }).then(ok) };
        for (const n of ['select', 'eq', 'gt', 'order']) q[n] = jest.fn(() => q);
        mockFrom.mockReturnValue(q);
        await invoicesService.getMaterialLots('8');
        await adjustmentsService.getMaterialAdjustments('8');
        expect(mockRpc).not.toHaveBeenCalled();
    });

    it('super admin segue pelas consultas com RLS', async () => {
        mockUser.mockResolvedValue({ id: '5', companyId: '1', isAdminSuper: true });
        const q: any = { then: (ok: any) => Promise.resolve({ data: [], error: null }).then(ok) };
        for (const n of ['select', 'eq', 'gt', 'order']) q[n] = jest.fn(() => q);
        mockFrom.mockReturnValue(q);
        await invoicesService.getMaterialLots('8');
        expect(mockRpc).not.toHaveBeenCalled();
    });
});
