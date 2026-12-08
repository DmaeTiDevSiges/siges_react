import { materialsService } from './materialsService';
import { supabase } from '../core/supabase';
import { usersService } from '../users/usersService';

jest.mock('../core/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('../users/usersService', () => ({ usersService: { getCurrentUser: jest.fn() } }));

describe('getMaterials: filtro por empresa (provider_company_id)', () => {
    let query: any;

    beforeEach(() => {
        query = {};
        for (const method of ['select', 'order', 'eq', 'ilike']) query[method] = jest.fn(() => query);
        query.range = jest.fn().mockResolvedValue({ data: [], error: null, count: 0 });
        (supabase.from as jest.Mock).mockReturnValue(query);
    });

    const search = async (isAdminSuper: boolean, providerFilter?: string) => {
        (usersService.getCurrentUser as jest.Mock).mockResolvedValue({ id: '1', companyId: '7', isAdminSuper });
        await materialsService.getMaterials('all', 'cabo', undefined, 1, 50, providerFilter);
        return query.eq.mock.calls.filter((c: any[]) => c[0] === 'provider_company_id').map((c: any[]) => c[1]);
    };

    it('super admin filtra pela empresa escolhida', async () => {
        expect(await search(true, '20')).toEqual([20]);
    });

    it('sem escolha, vale a empresa do usuário', async () => {
        expect(await search(true)).toEqual([7]);
    });

    it('usuário comum não troca de empresa', async () => {
        expect(await search(false, '20')).toEqual([7]);
    });
});
