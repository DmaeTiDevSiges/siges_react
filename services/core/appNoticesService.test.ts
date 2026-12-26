const mockOrder = jest.fn();
const mockWhere = jest.fn();
jest.mock('./supabase', () => {
    const query: any = {
        select: () => query,
        order: (...args: unknown[]) => { mockOrder(...args); return query; },
        eq: (...args: unknown[]) => { mockWhere('eq', ...args); return query; },
        gte: (...args: unknown[]) => { mockWhere('gte', ...args); return query; },
        lt: (...args: unknown[]) => { mockWhere('lt', ...args); return query; },
        range: async () => ({ data: [], error: null, count: 0 }),
    };
    return { supabase: { from: () => query } };
});
jest.mock('./appNoticesWorkersService', () => ({ appNoticesWorkersService: {} }));

import { appNoticesService } from './appNoticesService';

it('lista os avisos do início de vigência mais recente para o mais antigo', async () => {
    await appNoticesService.listNotices();
    expect(mockOrder.mock.calls[0]).toEqual(['start_date', { ascending: false }]);
});

const NAIVE = expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
it.each([
    // Sem condição no início da vigência: o aviso agendado também é ativo.
    ['active' as const, [['eq', 'is_active', true], ['gte', 'end_date', NAIVE]]],
    ['inactive' as const, [['eq', 'is_active', false]]],
    ['expired' as const, [['lt', 'end_date', NAIVE]]],
])('status %s é filtrado na consulta', async (status, expected) => {
    mockWhere.mockClear();
    await appNoticesService.listNotices({ status });
    expect(mockWhere.mock.calls).toEqual(expected);
});
