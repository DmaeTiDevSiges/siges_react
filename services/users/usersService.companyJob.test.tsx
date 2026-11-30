const mockUpdate = jest.fn();
jest.mock('../core/supabase', () => ({
    supabase: {
        from: () => ({ update: (data: unknown) => { mockUpdate(data); return { eq: async () => ({ error: null }) }; } }),
        auth: { getUser: async () => ({ data: { user: null } }) },
    },
}));

import { usersService } from './usersService';

const save = async (companyJobId?: string) => {
    await usersService.updateProfile('uuid-1', { nameFull: 'Ana', ...(companyJobId === undefined ? {} : { companyJobId }) });
    return mockUpdate.mock.calls[0][0];
};

beforeEach(() => jest.clearAllMocks());

describe('updateProfile — cargo', () => {
    it('grava o cargo escolhido', async () => {
        expect(await save('2')).toMatchObject({ company_job_id: 2 });
    });
    it('"Nenhum" limpa o cargo', async () => {
        expect(await save('')).toMatchObject({ company_job_id: null });
    });
    it('sem alteração não envia a coluna', async () => {
        expect(await save()).not.toHaveProperty('company_job_id');
    });
});
