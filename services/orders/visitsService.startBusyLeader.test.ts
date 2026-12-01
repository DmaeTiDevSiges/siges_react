const mockRpc = jest.fn();
jest.mock('../core/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => mockRpc(...a) } }));
jest.mock('../media/r2Service', () => ({ r2Service: {} }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: jest.fn() }));
const mockSsUpdate = jest.fn();
jest.mock('./ordersService', () => ({ ordersService: { updateServiceRequestStatus: (...a: unknown[]) => mockSsUpdate(...a) } }));
jest.mock('./vehicleRentalService', () => ({ vehicleRentalService: {} }));

import { visitsService } from './visitsService';

const order = { id: '100', parentId: 99 };
const leader = { id: '7' };

afterEach(() => { jest.restoreAllMocks(); mockRpc.mockReset(); mockSsUpdate.mockReset(); });

describe('visitsService.startOrderVisit — líder ocupado', () => {
    it('recusa e não chama o banco quando o líder já está em visita em aberto', async () => {
        const spy = jest.spyOn(visitsService, 'getOpenVisitConflicts')
            .mockResolvedValue({ '7': [{ visitId: '5', mask: 'OS-1.01' }] });

        await expect(visitsService.startOrderVisit(order, leader)).rejects.toThrow(/já está na visita em aberto OS-1\.01/);

        expect(spy).toHaveBeenCalledWith(['7']);
        expect(mockRpc).not.toHaveBeenCalled();
        expect(mockSsUpdate).not.toHaveBeenCalled();
    });

    it('líder livre inicia a visita normalmente', async () => {
        jest.spyOn(visitsService, 'getOpenVisitConflicts').mockResolvedValue({});
        mockRpc.mockResolvedValue({ data: { success: true, message: 'ok', visit_id: 42 }, error: null });

        await expect(visitsService.startOrderVisit(order, leader)).resolves.toEqual({ visitId: '42' });

        expect(mockRpc).toHaveBeenCalledWith('flow_order_visit_create_v2', { payload: { order_id: 100, user_id: 7 } });
        expect(mockSsUpdate).toHaveBeenCalledWith('99');
    });

    it('conflito de outro usuário não bloqueia este líder', async () => {
        jest.spyOn(visitsService, 'getOpenVisitConflicts').mockResolvedValue({ '9': [{ visitId: '5', mask: 'OS-1.01' }] });
        mockRpc.mockResolvedValue({ data: { success: true, message: 'ok', visit_id: 43 }, error: null });

        await expect(visitsService.startOrderVisit(order, leader)).resolves.toEqual({ visitId: '43' });
    });
});
