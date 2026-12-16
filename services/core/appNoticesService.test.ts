const mockOrder = jest.fn();
jest.mock('./supabase', () => {
    const query: any = {
        select: () => query,
        order: (...args: unknown[]) => { mockOrder(...args); return query; },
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
