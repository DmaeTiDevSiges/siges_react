let mockVisits: any[] = [];

jest.mock('../core/supabase', () => ({
    supabase: {
        from: (table: string) => {
            const q: any = {
                select: () => q, eq: () => q, in: () => q, order: () => q,
                then: (ok: any, fail: any) => Promise.resolve({ data: table === 'v_orders_visits' ? mockVisits : [], error: null }).then(ok, fail),
            };
            return q;
        },
    },
}));
jest.mock('../media/r2Service', () => ({ r2Service: {} }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: (path?: string, name?: string) => (name ? `${path}/${name}` : '') }));
jest.mock('./ordersService', () => ({ ordersService: {} }));
jest.mock('./vehicleRentalService', () => ({ vehicleRentalService: {} }));

import { visitsService } from './visitsService';

// Abas Visitas da OS e da SS: o cartão mostra a empresa executora e a situação dos custos.
describe.each(['getVisitsByOrderId', 'getVisitsByParentOrderId'] as const)('visitsService.%s', method => {
    it('traz a empresa e a situação dos custos; sem situação gravada, a enviar', async () => {
        mockVisits = [
            {
                id: 1, o_provider_company_description: 'Alfa', o_provider_company_img_file_path: 'logos', o_provider_company_img_file_name: 'a.png',
                ov_costs_status: 'rejected', ov_costs_rejection_reason: 'Falta nota',
            },
            { id: 2, ov_costs_status: null },
        ];
        const [first, second] = await visitsService[method]('7');
        expect(first).toMatchObject({ providerCompanyName: 'Alfa', providerLogo: 'logos/a.png', ovCostsStatus: 'rejected', ovCostsRejectionReason: 'Falta nota' });
        expect(second.ovCostsStatus).toBe('pending');
        expect(second.providerLogo).toBeUndefined();
    });
});
