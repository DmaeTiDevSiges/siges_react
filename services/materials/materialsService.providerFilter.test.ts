import { materialsService } from './materialsService';
import { supabase } from '../core/supabase';
import { usersService } from '../users/usersService';

jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: (path?: string, name?: string) => (name ? `https://h.test/${path}/${name}` : null) }));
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

    it('usuário comum também filtra pela empresa escolhida', async () => {
        expect(await search(false, '20')).toEqual([20]);
    });

    it('usuário comum sem escolha usa a empresa dele', async () => {
        expect(await search(false)).toEqual([7]);
    });
});

describe('getMaterialProviderCompanies: manager ou viewer', () => {
    it('lista as prestadoras dos contratos do usuário e a empresa dele', async () => {
        (usersService.getCurrentUser as jest.Mock).mockResolvedValue({ id: '1', companyId: '7' });
        const managed: any = {};
        managed.select = jest.fn(() => managed);
        managed.eq = jest.fn(() => managed);
        managed.in = jest.fn().mockResolvedValue({
            data: [
                { contract: { provider_company_id: 20, is_deleted: false } },
                { contract: { provider_company_id: 20, is_deleted: false } },
                { contract: { provider_company_id: 30, is_deleted: true } },
            ],
            error: null,
        });
        const companies: any = {};
        companies.select = jest.fn(() => companies);
        companies.in = jest.fn(() => companies);
        companies.order = jest.fn().mockResolvedValue({ data: [{ id: 20, description: 'Sul', img_file_path: 'companies/20', img_file_name: 'logo.png' }, { id: 7, description: 'Sem logo' }], error: null });
        (supabase.from as jest.Mock).mockImplementation((table: string) => (table === 'contracts_managers' ? managed : companies));

        expect(await materialsService.getMaterialProviderCompanies()).toEqual([
            { id: '20', name: 'Sul', logoUrl: expect.stringContaining('logo.png') },
            { id: '7', name: 'Sem logo', logoUrl: undefined },
        ]);
        expect(managed.in).toHaveBeenCalledWith('role', ['manager', 'viewer']);
        expect(companies.in).toHaveBeenCalledWith('id', [7, 20]);
    });
});
