import * as fs from 'fs';
import * as path from 'path';

const html = fs.readFileSync(path.join(__dirname, '../../public/about.html'), 'utf8');
const body = html.match(/<body[^>]*>([\s\S]*?)<script>/)![1];
const script = html.match(/<script>([\s\S]*?)<\/script>/)![1];
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
const COMPANY = { id: 1, description: 'Alfa', email_sufix: '@alfa', is_available: true };

const mockLocation = { pathname: '/', search: '', hash: '', assign: jest.fn(), replace: jest.fn() };
const links = () => [...document.querySelectorAll<HTMLAnchorElement>('.hero [data-login]')];
const enter = () => links().find(a => a.textContent!.trim() === 'Entrar no SIGES')!;
const enterCommunity = () => links().find(a => a.textContent!.trim() === 'Entrar na Comunidade')!;

const load = () => {
    window.fetch = jest.fn((url: string) => {
        const reply = url.includes('/auth/v1/token')
            ? { access_token: 't', refresh_token: 'r', expires_in: 3600, user: { id: 'u1' } }
            : url.includes('v_companies') ? [COMPANY] : [];
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(reply) });
    }) as unknown as typeof fetch;
    document.body.innerHTML = body;
    new Function('location', script)(mockLocation);
};
const login = async () => {
    await flush();
    $<HTMLInputElement>('login-user').value = 'ana';
    $<HTMLInputElement>('login-password').value = 'segredo1';
    $('login-form').dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    await flush();
};

describe('landing: Entrar na Comunidade', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        jest.clearAllMocks();
        localStorage.clear();
        sessionStorage.clear();
        HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
        HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
    });
    afterEach(() => { delete (window as any).Capacitor; jest.clearAllTimers(); jest.useRealTimers(); });

    it('fica ao lado de "Entrar no SIGES", como botão secundário, e abre direto para quem já entrou', () => {
        load();
        expect(enter().nextElementSibling).toBe(enterCommunity());
        expect(enterCommunity().getAttribute('href')).toBe('/app#/community');
        expect(enterCommunity().dataset.next).toBe('/app#/community');
        expect(enterCommunity().className).toBe('btn btn-ghost');
        localStorage.setItem('sb-vps-auth-token', JSON.stringify({ refresh_token: 'r' }));
        const click = new MouseEvent('click', { cancelable: true, bubbles: true });
        document.body.addEventListener('click', e => { expect(e.defaultPrevented).toBe(false); e.preventDefault(); }, { once: true });
        enterCommunity().dispatchEvent(click);
        expect($('login-dialog').hasAttribute('open')).toBe(false);
    });

    it('abre o login e leva à Comunidade, mesmo com outra tela pedida antes', async () => {
        sessionStorage.setItem('siges_after_login', '/ordens?a=1');
        load();
        enterCommunity().click();
        expect($('login-dialog').hasAttribute('open')).toBe(true);
        await login();
        expect(mockLocation.assign.mock.calls).toEqual([['/app#/community']]);
        expect(sessionStorage.getItem('siges_after_login')).toBeNull();
    });

    it('no app Android/iOS, leva à Comunidade do pacote', async () => {
        (window as any).Capacitor = { isNativePlatform: () => true };
        load();
        enterCommunity().click();
        await login();
        expect(mockLocation.replace.mock.calls).toEqual([['/#/community']]);
    });

    it('no app Android/iOS, "Entrar" continua abrindo a raiz do pacote', async () => {
        (window as any).Capacitor = { isNativePlatform: () => true };
        load();
        enter().click();
        await login();
        expect(mockLocation.replace.mock.calls).toEqual([['/']]);
    });

    it('fechar e usar "Entrar" leva ao destino normal', async () => {
        load();
        enterCommunity().click();
        $('login-close').click();
        enter().click();
        await login();
        expect(mockLocation.assign.mock.calls).toEqual([['/app']]);
    });

    it('a tela pedida antes do login continua valendo para "Entrar"', async () => {
        sessionStorage.setItem('siges_after_login', '/ordens?a=1');
        load();
        enter().click();
        await login();
        expect(mockLocation.assign.mock.calls).toEqual([['/ordens?a=1']]);
    });
});
