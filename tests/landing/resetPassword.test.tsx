import * as fs from 'fs';
import * as path from 'path';
import { USED_RECOVERY_KEY } from '../../utils/landingLogin';

const html = fs.readFileSync(path.join(__dirname, '../../public/about.html'), 'utf8');
const body = html.match(/<body[^>]*>([\s\S]*?)<script>/)![1];
const script = html.match(/<script>([\s\S]*?)<\/script>/)![1];
const SESSION = 'sb-vps-auth-token';
const recovery = { access_token: 'tok', refresh_token: 'ref', expires_in: 3600, user: { id: 'u1' } };

type Reply = { status: number; body?: unknown } | 'offline';
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

/** Abre a landing com o link do e-mail; as respostas de cada rota saem em ordem (a última se repete). */
const openLink = async (replies: { verify: Reply[]; user?: Reply[] }) => {
    const calls: { route: string; init: RequestInit }[] = [];
    window.fetch = jest.fn((url: string, init: RequestInit) => {
        const route = url.endsWith('/auth/v1/verify') ? 'verify' : url.endsWith('/auth/v1/user') ? 'user' : 'other';
        calls.push({ route, init });
        const queue = route === 'other' ? [{ status: 200, body: [] }] : replies[route]!;
        const reply = queue.length > 1 ? queue.shift()! : queue[0];
        if (reply === 'offline') return Promise.reject(new TypeError('Failed to fetch'));
        return Promise.resolve({ ok: reply.status < 400, status: reply.status, json: () => Promise.resolve(reply.body ?? {}) });
    }) as unknown as typeof fetch;
    window.history.replaceState(null, '', '/reset-password?token_hash=abc&type=recovery');
    document.body.innerHTML = body;
    new Function(script)();
    await flush();
    return (route: string) => calls.filter((c) => c.route === route);
};
const save = async (password: string, confirm = password) => {
    $<HTMLInputElement>('reset-password').value = password;
    $<HTMLInputElement>('reset-confirm').value = confirm;
    $('login-form').dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    await flush();
};
const visible = (id: string) => !$(id).closest('[hidden]');
const error = () => $('login-error').textContent;

describe('link do e-mail: site, APK e template combinam', () => {
    const read = (f: string) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');

    it('o template usa /reset-password, que o nginx serve com a landing', () => {
        const links = [...read('public/email-templates/reset-password.html').matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
        expect(links).toHaveLength(2);
        links.forEach((l) => expect(l).toBe('https://siges-app.com.br/reset-password?token_hash={{ .TokenHash }}&amp;type=recovery'));
        expect(read('nginx.conf')).toMatch(/location = \/reset-password \{[^}]*try_files \/about\.html/);
    });

    it('o APK abre só esse endereço e o domínio autoriza o pacote', () => {
        expect(read('android/app/src/main/AndroidManifest.xml')).toMatch(
            /autoVerify="true"[\s\S]*?android:scheme="https" android:host="siges-app\.com\.br" android:path="\/reset-password"/,
        );
        const links = JSON.parse(read('public/.well-known/assetlinks.json'));
        // O pacote anterior continua autorizado enquanto houver aparelho com ele.
        expect(links.map((l: any) => l.target.package_name)).toEqual(['br.com.sigesapp.dmae', 'br.com.sigesapp']);
        links.forEach((l: any) => expect(l.target.sha256_cert_fingerprints[0]).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/));
        expect(read('capacitor.config.ts')).toContain("appId: 'br.com.sigesapp.dmae'");
        expect(read('android/app/build.gradle')).toContain("?: 'br.com.sigesapp.dmae')");
        expect(html).toContain(`'${USED_RECOVERY_KEY}'`);
    });
});

describe('landing: link do e-mail abre o modal "Nova senha"', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        localStorage.clear();
        HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
        HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); this.dispatchEvent(new Event('close')); };
    });
    afterEach(() => { jest.clearAllTimers(); jest.useRealTimers(); });

    it('mostra só os campos da nova senha, confirma o link e limpa a URL', async () => {
        const calls = await openLink({ verify: [{ status: 200, body: recovery }] });
        expect($('login-dialog').hasAttribute('open')).toBe(true);
        expect($('login-title').textContent).toBe('Nova senha');
        expect(['reset-password', 'reset-confirm', 'login-submit'].every(visible)).toBe(true);
        expect(['login-company', 'login-user', 'login-password', 'login-forgot', 'forgot-back'].some(visible)).toBe(false);
        expect(JSON.parse(calls('verify')[0].init.body as string)).toEqual({ type: 'recovery', token_hash: 'abc' });
        expect(window.location.pathname + window.location.search).toBe('/');
        expect(localStorage.getItem(SESSION)).toBeNull();
    });

    it('troca a senha com a sessão do link e só então guarda a sessão', async () => {
        const calls = await openLink({ verify: [{ status: 200, body: recovery }], user: [{ status: 200 }] });
        await save('segredo1');
        const { method, headers, body: sent } = calls('user')[0].init;
        expect(method).toBe('PUT');
        expect((headers as Record<string, string>).Authorization).toBe('Bearer tok');
        expect(JSON.parse(sent as string)).toEqual({ password: 'segredo1' });
        expect(calls('verify')).toHaveLength(1);
        expect(JSON.parse(localStorage.getItem(SESSION)!)).toMatchObject({ refresh_token: 'ref', expires_at: expect.any(Number) });
        expect(visible('reset-done')).toBe(true);
        expect(visible('login-submit')).toBe(false);
    });

    it('valida tamanho e confirmação sem chamar o servidor', async () => {
        const calls = await openLink({ verify: [{ status: 200, body: recovery }] });
        await save('123');
        expect(error()).toMatch(/pelo menos 6/);
        await save('segredo1', 'segredo2');
        expect(error()).toMatch(/não coincidem/);
        expect(calls('user')).toHaveLength(0);
    });

    it('senha igual à atual: avisa e deixa tentar outra', async () => {
        const calls = await openLink({ verify: [{ status: 200, body: recovery }], user: [{ status: 422, body: { error_code: 'same_password' } }, { status: 200 }] });
        await save('segredo1');
        expect(error()).toMatch(/diferente da senha atual/);
        expect(localStorage.getItem(SESSION)).toBeNull();
        await save('segredo2');
        expect(calls('verify')).toHaveLength(1);
        expect(visible('reset-done')).toBe(true);
    });

    it('link vencido: explica e oferece pedir outro', async () => {
        await openLink({ verify: [{ status: 403, body: { error_code: 'otp_expired' } }] });
        expect($('login-title').textContent).toBe('Recuperar senha');
        expect(error()).toBe('Este link venceu ou já foi usado. Peça um novo.');
        expect(['login-company', 'login-user', 'forgot-back'].every(visible)).toBe(true);
        expect(visible('reset-password')).toBe(false);
        expect(window.location.search).toBe('');
    });

    it('link de usuário suspenso: diz que o acesso está suspenso, não que o link venceu', async () => {
        await openLink({ verify: [{ status: 403, body: { error_code: 'user_banned' } }] });
        expect(error()).toBe('Seu acesso está suspenso. Fale com o administrador da sua empresa.');
    });

    it('sem conexão: não perde o link e confirma de novo ao salvar', async () => {
        const calls = await openLink({ verify: ['offline', { status: 200, body: recovery }], user: [{ status: 200 }] });
        expect(error()).toMatch(/conexão/);
        expect(window.location.search).toContain('token_hash=abc');
        await save('segredo1');
        expect(calls('verify')).toHaveLength(2);
        expect(visible('reset-done')).toBe(true);
    });

    it('clique fora do modal não fecha; fechar volta ao login', async () => {
        await openLink({ verify: [{ status: 200, body: recovery }] });
        $('login-dialog').dispatchEvent(new MouseEvent('click'));
        expect($('login-dialog').hasAttribute('open')).toBe(true);
        $('login-close').click();
        expect($('login-title').textContent).toBe('Bem-vindo de novo!');
        expect(visible('login-password')).toBe(true);
    });
});
