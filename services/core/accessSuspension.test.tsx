import {
    clearAccessSuspended, isAccessSuspended, isUserBannedError, markAccessSuspended,
    shouldShowSuspended, subscribeAccessSuspension, withSuspensionDetection,
} from './accessSuspension';

const REFRESH = 'https://x.test/auth/v1/token?grant_type=refresh_token';
const LOGIN = 'https://x.test/auth/v1/token?grant_type=password';

const response = (status: number, body: unknown) => {
    const res = { status, ok: status < 400, json: jest.fn(async () => body), clone: () => ({ json: async () => body }) };
    return res as unknown as Response;
};
const call = async (url: string, res: Response) => withSuspensionDetection(async () => res)(url);

describe('accessSuspension', () => {
    beforeEach(() => { localStorage.clear(); clearAccessSuspended(); });

    it('renovação recusada por user_banned marca a suspensão e devolve a resposta intacta', async () => {
        const res = response(400, { code: 400, error_code: 'user_banned' });
        expect(await call(REFRESH, res)).toBe(res);
        expect(res.json).not.toHaveBeenCalled();
        expect(isAccessSuspended()).toBe(true);
    });

    it('reconhece o formato novo da resposta, com o motivo em code', async () => {
        await call(REFRESH, response(400, { code: 'user_banned' }));
        expect(isAccessSuspended()).toBe(true);
    });

    it.each([
        ['outro motivo', response(400, { error_code: 'refresh_token_not_found' })],
        ['5xx', response(503, { error_code: 'user_banned' })],
    ])('não marca por %s', async (_n, res) => {
        await call(REFRESH, res);
        expect(isAccessSuspended()).toBe(false);
    });

    it('resposta sem JSON e queda de rede não marcam', async () => {
        const html = { status: 400, ok: false, clone: () => ({ json: async () => { throw new SyntaxError('x'); } }) } as unknown as Response;
        expect(await call(REFRESH, html)).toBe(html);
        await expect(withSuspensionDetection(async () => { throw new TypeError('Failed to fetch'); })(REFRESH)).rejects.toThrow('Failed to fetch');
        expect(isAccessSuspended()).toBe(false);
    });

    it('login recusado com user_banned não marca (aparelho compartilhado)', async () => {
        await call(LOGIN, response(400, { error_code: 'user_banned' }));
        expect(isAccessSuspended()).toBe(false);
    });

    it('sessão aceita limpa a marca; outra chamada não', async () => {
        markAccessSuspended();
        await call('https://x.test/rest/v1/users', response(200, []));
        expect(isAccessSuspended()).toBe(true);
        await call(LOGIN, response(200, {}));
        expect(isAccessSuspended()).toBe(false);
    });

    it('avisa quem acompanha ao marcar e ao limpar', () => {
        const cb = jest.fn();
        const stop = subscribeAccessSuspension(cb);
        markAccessSuspended();
        clearAccessSuspended();
        stop();
        markAccessSuspended();
        expect(cb).toHaveBeenCalledTimes(2);
    });

    it('a marca não fica no aparelho: ao reabrir, quem explica é o login', () => {
        markAccessSuspended();
        expect(localStorage).toHaveLength(0);
    });

    const base = { isHeld: false, statusId: 2, hasOpenVisit: false, hasUser: true, isMarked: false, isImpersonating: false };
    it.each([
        ['ativo', {}, false],
        ['inativo', { statusId: 3 }, true],
        ['em análise', { statusId: 1 }, false],
        ['inativo em visita', { statusId: 3, hasOpenVisit: true }, false],
        ['inativo com início de visita ainda por enviar', { statusId: 3, isHeld: true }, false],
        ['ativo com marca antiga', { isMarked: true }, false],
        ['sem usuário e com marca', { hasUser: false, statusId: undefined, isMarked: true }, true],
        ['sem usuário e sem marca', { hasUser: false, statusId: undefined }, false],
        ['administrador dentro da conta de um inativo', { statusId: 3, isImpersonating: true }, false],
    ])('mostra a tela? %s', (_n, patch, expected) => {
        expect(shouldShowSuspended({ ...base, ...patch })).toBe(expected);
    });

    it('identifica o erro de login de usuário bloqueado', () => {
        expect(isUserBannedError({ code: 'user_banned' })).toBe(true);
        expect(isUserBannedError({ code: 'invalid_credentials' })).toBe(false);
        expect(isUserBannedError(null)).toBe(false);
    });
});
