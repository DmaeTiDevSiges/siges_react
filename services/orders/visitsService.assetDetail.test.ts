/** Detalhe do relatório do ativo: campos que o assistente de divulgação usa. */
const mockRow = {
    id: 9, ov_id: 7, asset_id: 1, processing_id: 5, o_type_id: 1, o_contract_id: 2, o_company_id: 4,
    activities_description: 'Troca de rolamentos', reported_user_name_short: 'Ana Souza',
};
jest.mock('../core/supabase', () => {
    const q: any = { select: () => q, eq: () => q, single: async () => ({ data: mockRow, error: null }) };
    return { supabase: { from: () => q } };
});
jest.mock('./lastRecorderReading', () => ({ getSectorRecorder: async () => ({ unit: null, last: undefined }) }));
jest.mock('../core/offlineUuidInsert', () => ({ insertWithOfflineUuid: jest.fn() }));
jest.mock('../media/r2Service', () => ({ r2Service: {} }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: jest.fn() }));
jest.mock('./ordersService', () => ({ ordersService: {} }));
jest.mock('./vehicleRentalService', () => ({ vehicleRentalService: {} }));

import { visitsService } from './visitsService';

it('traz as atividades feitas e quem reportou', async () => {
    await expect(visitsService.getOrderVisitAssetById('9')).resolves.toMatchObject({
        activitiesDescription: 'Troca de rolamentos', reportedUserNameShort: 'Ana Souza',
    });
});
