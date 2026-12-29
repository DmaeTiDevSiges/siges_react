const mockUpdate = jest.fn((_values: unknown) => ({ eq: async () => ({ error: null }) }));
let mockRows: unknown[] = [];
jest.mock('../core/supabase', () => ({
    supabase: { from: () => ({ select: () => ({ eq: async () => ({ data: mockRows, error: null }) }), update: (v: unknown) => mockUpdate(v) }) },
}));
jest.mock('../media/r2Service', () => ({ r2Service: {} }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: () => undefined }));
jest.mock('../users/usersService', () => ({ usersService: {} }));
jest.mock('../users/userTrackerService', () => ({ applyTrackerPositions: jest.fn() }));

import { companiesService } from './companiesService';

it('total previsto sai dos valores atuais, não do total gravado antes', async () => {
    mockRows = [{ id: 1, contract_id: 12, service_id: 5, value_unit: 100, discount: 0.9, amount: 3, value_total: 1 }];
    const [service] = await companiesService.getContractServices('12');
    expect(service.valueTotal).toBeCloseTo(270);
});

it('salvar grava também o total previsto', async () => {
    await companiesService.updateContractService('1', { valueUnit: 100, amount: 3, valueTotal: 270 });
    expect(mockUpdate).toHaveBeenCalledWith({ value_unit: 100, amount: 3, value_total: 270 });
});
