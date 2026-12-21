let result: { data: any; error: any } = { data: [], error: null };
const calls: Array<[string, ...any[]]> = [];

jest.mock('../core/supabase', () => {
    const q: any = {
        select: (c: string) => { calls.push(['select', c]); return q; },
        eq: (c: string, v: any) => { calls.push(['eq', c, v]); return q; },
        then: (ok: any, ko: any) => Promise.resolve(result).then(ok, ko),
    };
    return { supabase: { from: (t: string) => { calls.push(['from', t]); return q; } } };
});

import { getManagerContractIds } from './contractManagerIds';

beforeEach(() => { calls.length = 0; });

describe('getManagerContractIds', () => {
    it('busca só os contratos em que o usuário é gestor, como texto', async () => {
        result = { data: [{ contract_id: 7 }, { contract_id: 9 }], error: null };
        await expect(getManagerContractIds('5')).resolves.toEqual(['7', '9']);
        expect(calls).toContainEqual(['from', 'contracts_managers']);
        expect(calls).toContainEqual(['eq', 'manager_id', '5']);
        expect(calls).toContainEqual(['eq', 'role', 'manager']);
        expect(calls).toContainEqual(['eq', 'is_deleted', false]);
    });

    it('erro na consulta devolve lista vazia', async () => {
        result = { data: null, error: { message: 'falhou' } };
        await expect(getManagerContractIds('5')).resolves.toEqual([]);
    });
});
