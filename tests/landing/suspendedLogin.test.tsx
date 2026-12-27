import * as fs from 'fs';
import * as path from 'path';
import { ACCESS_SUSPENDED_MESSAGE, isAccessSuspended, markAccessSuspended } from '../../services/core/accessSuspension';

const html = fs.readFileSync(path.join(__dirname, '../../public/about.html'), 'utf8');
const body = html.match(/<body[^>]*>([\s\S]*?)<script>/)![1];
const script = html.match(/<script>([\s\S]*?)<\/script>/)![1];
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
const COMPANY = { id: 1, description: 'Alfa', email_sufix: '@alfa', is_available: true };

const login = async (status: number, reply: unknown) => {
    window.fetch = jest.fn((url: string) => {
        const [s, b] = url.includes('/auth/v1/token') ? [status, reply] : [200, url.includes('v_companies') ? [COMPANY] : []];
        return Promise.resolve({ ok: s < 400, status: s, json: () => Promise.resolve(b) });
    }) as unknown as typeof fetch;
    document.body.innerHTML = body;
    new Function(script)();
    document.querySelector<HTMLElement>('[data-login]')!.click();
    await flush();
    $<HTMLInputElement>('login-user').value = 'ana';
    $<HTMLInputElement>('login-password').value = 'segredo1';
    $('login-form').dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    await flush();
};

describe('landing: login de usuário suspenso', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        localStorage.clear();
        HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
        HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
        jest.spyOn(console, 'error').mockImplementation(() => {}); // jsdom não navega
    });
    afterEach(() => { jest.clearAllTimers(); jest.useRealTimers(); jest.restoreAllMocks(); });

    it('explica que o acesso está suspenso, com o mesmo texto do app', async () => {
        await login(400, { code: 400, error_code: 'user_banned', msg: 'User is banned' });
        expect($('login-error').textContent).toBe(ACCESS_SUSPENDED_MESSAGE);
        expect($<HTMLButtonElement>('login-submit').disabled).toBe(false);
    });

    it('senha errada e falha do servidor mantêm as mensagens de antes', async () => {
        await login(400, { error_code: 'invalid_credentials' });
        expect($('login-error').textContent).toBe('Usuário ou senha inválidos.');
        await login(503, {});
        expect($('login-error').textContent).toBe('Não foi possível entrar agora. Verifique a conexão e tente de novo.');
    });

    it('entrar limpa a suspensão deixada por outra pessoa no aparelho', async () => {
        markAccessSuspended();
        await login(200, { access_token: 't', refresh_token: 'r', expires_in: 3600, user: { id: 'u1' } });
        expect(isAccessSuspended()).toBe(false);
    });
});
