const mockFrom = jest.fn();
jest.mock('../core/supabase', () => ({ supabase: { from: (t: string) => mockFrom(t) } }));
jest.mock('../media/r2Service', () => ({ r2Service: {} }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: jest.fn() }));
jest.mock('./ordersService', () => ({ ordersService: {} }));
jest.mock('./vehicleRentalService', () => ({ vehicleRentalService: {} }));
jest.mock('../../utils/dateUtils', () => ({
    ...jest.requireActual('../../utils/dateUtils'),
    getBrazilTimestamp: () => '2026-12-02T10:00:00',
}));

import { visitsService } from './visitsService';

const chain = (result: { data?: unknown; error?: unknown }) => {
    const q: any = { then: (ok: any, fail: any) => Promise.resolve({ data: null, error: null, ...result }).then(ok, fail) };
    for (const n of ['select', 'update', 'eq', 'in', 'not']) q[n] = jest.fn(() => q);
    return q;
};

const row = (id: number, over: Record<string, unknown> = {}) => ({ id, ov_processing_id: 5, ov_is_filed: false, ...over });
const asset = (ovId: number, processing = 5) => ({ ov_id: ovId, processing_id: processing });

const params = { visitIds: ['1', '2', '3'], contractId: '9', userId: '7', paymentAt: '2026-12-01', paymentDoc: ' P-1 ' };

beforeEach(() => { jest.clearAllMocks(); mockFrom.mockReset(); });

describe('visitsService.fileOrderVisitsBatch', () => {
    it('lista vazia não chama o banco', async () => {
        await expect(visitsService.fileOrderVisitsBatch({ ...params, visitIds: [] })).resolves.toEqual({ filedIds: [], ignoredCount: 0 });
        expect(mockFrom).not.toHaveBeenCalled();
    });

    it('arquiva só as elegíveis do contrato e conta as ignoradas', async () => {
        const read = chain({ data: [row(1), row(2, { ov_is_filed: true }), row(3)] });
        const assets = chain({ data: [asset(1), asset(1), asset(2), asset(3), asset(3, 4)] });
        const write = chain({ data: [{ id: 1 }] });
        mockFrom.mockReturnValueOnce(read).mockReturnValueOnce(assets).mockReturnValueOnce(write);

        const result = await visitsService.fileOrderVisitsBatch(params);

        expect(mockFrom).toHaveBeenNthCalledWith(1, 'v_orders_visits');
        expect(read.in).toHaveBeenCalledWith('id', [1, 2, 3]);
        expect(read.eq).toHaveBeenCalledWith('o_contract_id', 9);
        expect(mockFrom).toHaveBeenNthCalledWith(2, 'orders_visits_assets');
        expect(assets.in).toHaveBeenCalledWith('ov_id', [1, 3]);
        expect(mockFrom).toHaveBeenNthCalledWith(3, 'orders_visits');
        expect(write.update).toHaveBeenCalledWith({
            ov_is_filed: true,
            ov_approved_filed_user_id: '7',
            ov_approved_filed_at: '2026-12-02T10:00:00',
            ov_payment_at: '2026-12-01',
            ov_payment_doc: 'P-1',
        });
        expect(write.in).toHaveBeenCalledWith('id', [1]);
        expect(write.eq).toHaveBeenCalledWith('ov_processing_id', 5);
        expect(write.not).toHaveBeenCalledWith('ov_is_filed', 'is', true);
        expect(result).toEqual({ filedIds: ['1'], ignoredCount: 2 });
    });

    it('visita sem nenhum ativo não é elegível', async () => {
        mockFrom.mockReturnValueOnce(chain({ data: [row(1)] })).mockReturnValueOnce(chain({ data: [] }));
        await expect(visitsService.fileOrderVisitsBatch({ ...params, visitIds: ['1'] })).resolves.toEqual({ filedIds: [], ignoredCount: 1 });
        expect(mockFrom).toHaveBeenCalledTimes(2);
    });

    it('nenhuma elegível: não faz update', async () => {
        mockFrom.mockReturnValueOnce(chain({ data: [row(1, { ov_processing_id: 4 })] })).mockReturnValueOnce(chain({ data: [asset(1)] }));
        await expect(visitsService.fileOrderVisitsBatch({ ...params, visitIds: ['1'] })).resolves.toEqual({ filedIds: [], ignoredCount: 1 });
        expect(mockFrom).toHaveBeenCalledTimes(1);
    });

    it('documento vazio grava null', async () => {
        const write = chain({ data: [{ id: 1 }] });
        mockFrom.mockReturnValueOnce(chain({ data: [row(1)] })).mockReturnValueOnce(chain({ data: [asset(1)] })).mockReturnValueOnce(write);
        await visitsService.fileOrderVisitsBatch({ ...params, visitIds: ['1'], paymentDoc: '  ' });
        expect(write.update).toHaveBeenCalledWith(expect.objectContaining({ ov_payment_doc: null }));
    });

    it('erro do banco propaga', async () => {
        mockFrom.mockReturnValueOnce(chain({ error: new Error('falhou') }));
        await expect(visitsService.fileOrderVisitsBatch(params)).rejects.toThrow('falhou');
    });
});
