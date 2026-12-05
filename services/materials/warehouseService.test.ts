const update = jest.fn();
jest.mock('../core/supabase', () => ({ supabase: { from: () => ({ update }) } }));
jest.mock('../users/usersService', () => ({ usersService: {} }));
import { warehouseService } from './warehouseService';

it('updateWarehouseMaterial sem quantity não envia a coluna', async () => {
    update.mockReturnValue({ eq: () => ({ eq: () => Promise.resolve({ error: null }) }) });
    await warehouseService.updateWarehouseMaterial('2', '8', { minStock: 2.5 });
    expect(update.mock.calls[0][0]).toMatchObject({ min_stock: 2.5 });
    expect(update.mock.calls[0][0]).not.toHaveProperty('quantity');
});
