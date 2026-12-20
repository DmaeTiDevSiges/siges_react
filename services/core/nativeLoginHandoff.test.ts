import { createNativeLoginHandoff, NATIVE_LOGIN_HANDOFF_KEY } from './nativeLoginHandoff';

const KEY = 'sb-vps-auth-token';
const session = JSON.stringify({ access_token: 'a', refresh_token: 'r' });

const setup = (value: string | null, save = jest.fn().mockResolvedValue(undefined)) => {
    const data: Record<string, string> = value === null ? {} : { [NATIVE_LOGIN_HANDOFF_KEY]: value };
    const local = { getItem: (k: string) => data[k] ?? null, removeItem: (k: string) => { delete data[k]; } };
    return { data, save, take: createNativeLoginHandoff(KEY, { local, save }) };
};

describe('entrega da sessão da landing para o app nativo', () => {
    it('move a sessão para o armazenamento nativo e apaga a chave temporária', async () => {
        const { data, save, take } = setup(session);
        await take();
        expect(save).toHaveBeenCalledWith(KEY, session);
        expect(data).toEqual({});
    });

    it('leituras simultâneas gravam uma vez só', async () => {
        const { save, take } = setup(session);
        await Promise.all([take(), take(), take()]);
        expect(save).toHaveBeenCalledTimes(1);
    });

    it('sem login novo, não mexe na sessão guardada', async () => {
        const { save, take } = setup(null);
        await take();
        expect(save).not.toHaveBeenCalled();
    });

    it.each(['{', '{}', 'null'])('descarta valor inválido (%s)', async (value) => {
        const { data, save, take } = setup(value);
        await take();
        expect(save).not.toHaveBeenCalled();
        expect(data).toEqual({});
    });

    it('se a gravação falhar, mantém a chave e tenta de novo na próxima leitura', async () => {
        const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
        const save = jest.fn().mockRejectedValueOnce(new Error('disco')).mockResolvedValue(undefined);
        const { data, take } = setup(session, save);
        await take();
        expect(data[NATIVE_LOGIN_HANDOFF_KEY]).toBe(session);
        await take();
        expect(save).toHaveBeenCalledTimes(2);
        expect(data).toEqual({});
        error.mockRestore();
    });
});
