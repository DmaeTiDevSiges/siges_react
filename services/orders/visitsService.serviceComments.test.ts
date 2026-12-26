const mockFrom = jest.fn();
jest.mock('../core/supabase', () => ({ supabase: { from: (t: string) => mockFrom(t) } }));
jest.mock('./ordersService', () => ({ ordersService: {} }));
jest.mock('../users/usersService', () => ({ usersService: {} }));
jest.mock('../media/r2Service', () => ({ r2Service: {} }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: jest.fn() }));

import { visitsService } from './visitsService';

const chain = (result: { data?: unknown; error?: unknown }) => {
    const q: any = { then: (ok: any, fail: any) => Promise.resolve({ data: null, error: null, ...result }).then(ok, fail) };
    for (const n of ['select', 'update', 'eq', 'in', 'single']) q[n] = jest.fn(() => q);
    return q;
};

describe('visitsService - observações do serviço', () => {
    beforeEach(() => mockFrom.mockReset());

    it('lê comments da tabela (a view não traz a coluna)', async () => {
        const view = chain({ data: [{ id: 4, ov_id: 9 }, { id: 5, ov_id: 9 }] });
        const table = chain({ data: [{ id: 4, comments: 'NF 123 - Prestador X' }] });
        mockFrom.mockImplementation((t: string) => (t.startsWith('v_') ? view : table));
        const list = await visitsService.getOrderVisitServices('9');
        expect(list.map(s => s.comments)).toEqual(['NF 123 - Prestador X', '']);
    });

    it('lê service_id da tabela (a view não traz): é ele que marca "Na visita"', async () => {
        const view = chain({ data: [{ id: 4, ov_id: 9 }] });
        const table = chain({ data: [{ id: 4, comments: null, service_id: 50 }] });
        mockFrom.mockImplementation((t: string) => (t.startsWith('v_') ? view : table));
        const [item] = await visitsService.getOrderVisitServices('9');
        expect(item.serviceId).toBe('50');
        expect(table.select).toHaveBeenCalledWith('id, comments, service_id');
    });

    it('grava só o texto, sem recalcular valores; vazio vira null', async () => {
        const table = chain({ data: { amount: 2, value_unit: 10, discount: 1 } });
        mockFrom.mockReturnValue(table);
        await visitsService.updateOrderVisitService('4', { comments: '  NF 9  ' });
        await visitsService.updateOrderVisitService('4', { comments: '   ' });
        expect(table.update.mock.calls.map((c: any[]) => c[0].comments)).toEqual(['NF 9', null]);
        expect(table.update.mock.calls[0][0]).not.toHaveProperty('value_total');
    });

    it('materiais da visita (relatório PDF) trazem comments', async () => {
        const view = chain({ data: [{ id: 7, ova_id: 3 }] });
        const table = chain({ data: [{ id: 7, comments: 'NF 88' }] });
        mockFrom.mockImplementation((t: string) => (t.startsWith('v_') ? view : table));
        const list = await visitsService.getOrderVisitAssetsMaterialsByVisit('9');
        expect(list[0].comments).toBe('NF 88');
    });
});
