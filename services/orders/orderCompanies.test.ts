const mockResult: { data: any[] | null; error: unknown } = { data: [], error: null };
const mockFrom = jest.fn();
jest.mock('../core/supabase', () => ({
    supabase: {
        from: (table: string) => {
            mockFrom(table);
            const q: any = { then: (ok: any, fail: any) => Promise.resolve(mockResult).then(ok, fail) };
            for (const m of ['select', 'in', 'eq', 'neq', 'not', 'order']) q[m] = () => q;
            return q;
        },
    },
}));
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: (path?: string, name?: string) => (name ? `${path}/${name}` : '') }));

import { withOrderCompanies } from './orderCompanies';

const companies = [{ id: 1, description: 'Alfa', img_file_path: 'p', img_file_name: 'a.png' }, { id: 2, description: 'Beta' }];
beforeEach(() => { mockFrom.mockClear(); mockResult.data = []; mockResult.error = null; });

it('agrupa as empresas das OS de cada SS, sem repetir', async () => {
    mockResult.data = [
        { parent_id: 9, provider_company_id: 1 }, { parent_id: 9, provider_company_id: 2 }, { parent_id: 9, provider_company_id: 1 },
        { parent_id: 10, provider_company_id: null },
    ];
    const [nine, ten] = await withOrderCompanies([{ id: '9' }, { id: '10' }] as any, companies);
    expect(nine.orderCompanies).toEqual([{ id: '1', name: 'Alfa', logo: 'p/a.png' }, { id: '2', name: 'Beta', logo: undefined }]);
    expect(ten.orderCompanies).toBeUndefined();
});

it('lista vazia não consulta; falha mantém a lista', async () => {
    await withOrderCompanies([], companies);
    expect(mockFrom).not.toHaveBeenCalled();
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockResult.error = new Error('sem rede');
    const orders = [{ id: '9' }] as any;
    expect(await withOrderCompanies(orders, companies)).toBe(orders);
});
