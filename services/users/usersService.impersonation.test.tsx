const calls: string[] = [];
const mockRpc = jest.fn();
const mockSetSession = jest.fn();
const mockTempSignIn = jest.fn();
const mockCreateClient = jest.fn((..._args: unknown[]) => ({
    auth: { signInWithPassword: (c: unknown) => { calls.push('signIn'); return mockTempSignIn(c); } },
}));

jest.mock('../core/supabase', () => ({
    supabase: {
        rpc: (name: string, params: unknown) => { calls.push(name); return mockRpc(name, params); },
        auth: { setSession: (tokens: unknown) => { calls.push('setSession'); return mockSetSession(tokens); } },
    },
}));
jest.mock('@supabase/supabase-js', () => ({ createClient: (...args: unknown[]) => mockCreateClient(...args) }));

import { usersService } from './usersService';

const credentials = { email: 'alvo@exemplo.com', password: 'temporaria', uuid: 'uuid-alvo' };
const ok = { data: { success: true }, error: null };
const rpcResults = (generate: object, restore: object = ok) =>
    mockRpc.mockImplementation(async (name: string) => (name === 'generate_impersonation_link' ? generate : restore));

beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    calls.length = 0;
    rpcResults({ data: credentials, error: null });
    mockTempSignIn.mockResolvedValue({ data: { session: { access_token: 'a-alvo', refresh_token: 'r-alvo' } }, error: null });
    mockSetSession.mockResolvedValue({ error: null });
});

describe('impersonateUser', () => {
    it('restaura a senha original antes de trocar para a sessão do usuário', async () => {
        await usersService.impersonateUser('42');

        expect(calls).toEqual(['generate_impersonation_link', 'signIn', 'restore_original_password', 'setSession']);
        expect(mockRpc).toHaveBeenCalledWith('generate_impersonation_link', { p_target_user_id: 42 });
        expect(mockTempSignIn).toHaveBeenCalledWith({ email: credentials.email, password: credentials.password });
        expect(mockRpc).toHaveBeenCalledWith('restore_original_password', { p_user_uuid: 'uuid-alvo' });
        expect(mockSetSession).toHaveBeenCalledWith({ access_token: 'a-alvo', refresh_token: 'r-alvo' });
    });

    it('faz o login temporário sem tocar na sessão salva do admin', async () => {
        await usersService.impersonateUser('42');

        expect(mockCreateClient.mock.calls[0][2]).toMatchObject({ auth: { persistSession: false, autoRefreshToken: false } });
    });

    it('restaura a senha mesmo se o login temporário falhar', async () => {
        mockTempSignIn.mockResolvedValue({ data: { session: null }, error: { message: 'credenciais inválidas' } });

        await expect(usersService.impersonateUser('42')).rejects.toThrow('Falha ao entrar na conta');
        expect(calls).toEqual(['generate_impersonation_link', 'signIn', 'restore_original_password']);
    });

    it('restaura a senha mesmo se o login temporário lançar erro de rede', async () => {
        mockTempSignIn.mockRejectedValue(new Error('sem rede'));

        await expect(usersService.impersonateUser('42')).rejects.toThrow('sem rede');
        expect(calls).toContain('restore_original_password');
    });

    it('não entra na conta se a senha não puder ser restaurada', async () => {
        rpcResults({ data: credentials, error: null }, { data: null, error: { message: 'falhou' } });

        await expect(usersService.impersonateUser('42')).rejects.toThrow('senha original não foi restaurada');
        expect(mockSetSession).not.toHaveBeenCalled();
    });

    it('repassa a mensagem de recusa do banco', async () => {
        rpcResults({ data: null, error: { message: 'Apenas super admins podem entrar como outro usuário' } });

        await expect(usersService.impersonateUser('42')).rejects.toThrow('Apenas super admins');
        expect(calls).toEqual(['generate_impersonation_link']);
    });

    it('rejeita resposta sem credenciais', async () => {
        rpcResults({ data: {}, error: null });

        await expect(usersService.impersonateUser('42')).rejects.toThrow('Resposta inválida');
    });
});

describe('exitImpersonation', () => {
    it('só volta à sessão do admin, sem mexer em senha', async () => {
        await usersService.exitImpersonation('acesso', 'renovacao');

        expect(mockSetSession).toHaveBeenCalledWith({ access_token: 'acesso', refresh_token: 'renovacao' });
        expect(mockRpc).not.toHaveBeenCalled();
    });

    it('falha se a sessão do admin não voltar', async () => {
        mockSetSession.mockResolvedValue({ error: { message: 'token expirado' } });

        await expect(usersService.exitImpersonation('acesso', 'renovacao'))
            .rejects.toThrow('Erro ao restaurar sessão do admin');
    });
});
