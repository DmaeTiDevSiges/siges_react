const mockFrom = jest.fn();
jest.mock('../core/supabase', () => ({ supabase: { from: (t: string) => mockFrom(t) } }));
jest.mock('../media/r2Service', () => ({ r2Service: {} }));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: (p?: string, n?: string) => (n ? `${p}/${n}` : undefined) }));
jest.mock('../users/usersService', () => ({ usersService: {} }));
jest.mock('../users/userTrackerService', () => ({ applyTrackerPositions: jest.fn() }));

import { companiesService } from './companiesService';

const row = {
    id: 12, client_company_id: 1, client_department_id: 9, provider_company_id: 2, provider_department_id: 4, client_id: 3,
    description: 'Man Eletromec', code: '25.10', is_available: true, is_deleted: false,
    date_start: '2026-01-01T00:00:00', date_end: '2027-01-01T00:00:00', total_value: 1500,
};
const results = (over: Record<string, unknown> = {}): Record<string, any> => ({
    contracts: { data: row, error: null },
    v_companies: { data: [{ id: 1, description: 'Cliente SA' }, { id: 2, description: 'Prestadora', img_file_path: 'logo', img_file_name: 'a.jpg' }], error: null },
    cfg_departments: { data: [{ id: 9, description: 'Obras' }, { id: 4, description: 'Manutenção' }], error: null },
    clients: { data: [{ id: 3, name: 'DMAE' }], error: null },
    ...over,
});
const setup = (over?: Record<string, unknown>) => {
    const r = results(over);
    mockFrom.mockImplementation((table: string) => {
        const chain: any = { select: () => chain, eq: () => chain, in: () => chain, single: async () => r[table], then: (ok: any, no: any) => Promise.resolve(r[table]).then(ok, no) };
        return chain;
    });
};

describe('getContractById', () => {
    beforeEach(() => { jest.spyOn(console, 'error').mockImplementation(() => {}); });
    afterEach(() => jest.restoreAllMocks());

    it('traz datas, valor, nomes e logo', async () => {
        setup();
        expect(await companiesService.getContractById('12')).toMatchObject({
            id: '12', description: 'Man Eletromec', rawDescription: 'Man Eletromec',
            dateStart: row.date_start, dateEnd: row.date_end, totalValue: 1500,
            clientCompanyName: 'Cliente SA', providerCompanyName: 'Prestadora', logoUrl: 'logo/a.jpg',
            clientDepartmentName: 'Obras', providerDepartmentName: 'Manutenção', clientName: 'DMAE',
        });
    });

    it('falha ao buscar nomes não derruba o contrato', async () => {
        const fail = { data: null, error: { message: 'x' } };
        setup({ v_companies: fail, cfg_departments: fail, clients: fail });
        const contract = await companiesService.getContractById('12');
        expect(contract).toMatchObject({ id: '12', totalValue: 1500, dateStart: row.date_start });
        expect(contract?.clientName).toBeUndefined();
    });

    it('contrato inexistente devolve null', async () => {
        setup({ contracts: { data: null, error: { message: 'x' } } });
        expect(await companiesService.getContractById('99')).toBeNull();
    });
});
