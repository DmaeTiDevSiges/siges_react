let mockVisits: any[] = [];

jest.mock('../core/supabase', () => ({
    supabase: {
        from: (table: string) => {
            const data = () => (table === 'v_orders_visits' ? mockVisits : []);
            const q: any = {
                select: () => q, eq: () => q, in: () => q, order: () => q,
                then: (ok: any, fail: any) => Promise.resolve({ data: data(), error: null }).then(ok, fail),
            };
            return q;
        },
    },
}));
jest.mock('../media/r2Service', () => ({ r2Service: {} }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: jest.fn() }));
jest.mock('./ordersService', () => ({ ordersService: {} }));
jest.mock('./vehicleRentalService', () => ({ vehicleRentalService: {} }));

import { visitsService } from './visitsService';

// O cartão da visita no Meu Painel só mostra o valor se a lista o trouxer.
describe.each(['getVisitsByLeader', 'getOpenChatVisitsForUser'] as const)('visitsService.%s', method => {
    it('traz o valor gravado na visita', async () => {
        mockVisits = [{ id: 1, ov_total_value: 412.5 }, { id: 2, ov_total_value: '80.25' }, { id: 3, ov_total_value: null }];

        const visits = await visitsService[method]('7');

        expect(visits.map(v => v.totalValue)).toEqual([412.5, 80.25, undefined]);
    });
});
