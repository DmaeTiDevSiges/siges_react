const mockUpdate = jest.fn();
jest.mock('../core/supabase', () => {
    // Cadeia permissiva: as consultas do aviso aos administradores devolvem vazio.
    const empty: any = new Proxy(() => empty, {
        get: (_t, p) => p === 'then' ? (ok: (v: unknown) => void) => ok({ data: null, error: null }) : empty,
        apply: () => empty,
    });
    return {
        supabase: {
            from: () => new Proxy({}, {
                get: (_t, p) => p === 'update'
                    ? (data: unknown) => { mockUpdate(data); return { eq: async () => ({ error: null }) }; }
                    : empty,
            }),
            rpc: (...args: unknown[]) => mockRpc(...args),
            auth: { getUser: async () => ({ data: { user: null } }) },
        },
    };
});
const mockRpc = jest.fn(async (..._args: unknown[]) => ({ data: 'uuid-1', error: null as null | { message: string } }));

import { usersService } from './usersService';

beforeEach(() => jest.clearAllMocks());

describe('createUser — expediente', () => {
    it('grava o expediente e o dia de referência informados', async () => {
        await usersService.createUser({
            email: 'a@b.c', teamId: '1', shiftStart: '19:00', shiftEnd: '07:00', workRegime: '12X36', shiftReferenceDate: '2026-12-17',
        }, 'senha123');
        expect(mockUpdate.mock.calls[0][0]).toMatchObject({
            shift_start: '19:00', shift_end: '07:00', work_regime: '12X36', shift_reference_date: '2026-12-17',
        });
    });

    it('sem expediente usa 08:00–18:00', async () => {
        await usersService.createUser({ email: 'a@b.c', teamId: '1' }, 'senha123');
        expect(mockUpdate.mock.calls[0][0]).toMatchObject({
            shift_start: '08:00:00', shift_end: '18:00:00', work_regime: 'SEG_SEX', shift_reference_date: null,
        });
    });
});

describe('createUser — login', () => {
    it('cria o login pela RPC de administrador (sem auth.signUp)', async () => {
        await usersService.createUser({ email: 'a@b.c', teamId: '1', nameFull: 'Ana' }, 'senha123');
        expect(mockRpc).toHaveBeenCalledWith('fc_admin_create_auth_user', {
            p_email: 'a@b.c', p_password: 'senha123', p_name: 'Ana',
        });
    });

    it('recusa do banco não grava o perfil', async () => {
        mockRpc.mockResolvedValueOnce({ data: null as any, error: { message: 'Somente administrador pode cadastrar usuários.' } });
        await expect(usersService.createUser({ email: 'a@b.c', teamId: '1' }, 'senha123'))
            .rejects.toThrow('Somente administrador');
        expect(mockUpdate).not.toHaveBeenCalled();
    });
});

describe('updateProfile — dia de referência', () => {
    it('null limpa a coluna', async () => {
        await usersService.updateProfile('uuid-1', { nameFull: 'Ana', shiftReferenceDate: null });
        expect(mockUpdate.mock.calls[0][0]).toHaveProperty('shift_reference_date', null);
    });

    it('grava o regime', async () => {
        await usersService.updateProfile('uuid-1', { nameFull: 'Ana', workRegime: 'SEG_SEX' });
        expect(mockUpdate.mock.calls[0][0]).toHaveProperty('work_regime', 'SEG_SEX');
    });

    it('sem a propriedade não altera a coluna', async () => {
        await usersService.updateProfile('uuid-1', { nameFull: 'Ana' });
        expect(mockUpdate.mock.calls[0][0].shift_reference_date).toBeUndefined();
        expect(mockUpdate.mock.calls[0][0].work_regime).toBeUndefined();
    });
});
