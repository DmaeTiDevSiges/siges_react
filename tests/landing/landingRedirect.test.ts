import * as fs from 'fs';
import * as path from 'path';
import * as vm from 'vm';

const code = fs.readFileSync(path.join(__dirname, '../../public/landing-redirect.js'), 'utf8');

type Opts = { url?: string; storage?: Record<string, string>; native?: boolean };
const run = ({ url = 'https://siges-app.com.br/', storage = {}, native = false }: Opts = {}) => {
    const u = new URL(url);
    const replace = jest.fn();
    const keys = Object.keys(storage);
    const window = {
        location: { protocol: u.protocol, hostname: u.hostname, pathname: u.pathname, search: u.search, hash: u.hash, replace },
        localStorage: { length: keys.length, key: (i: number) => keys[i] ?? null, getItem: (k: string) => storage[k] ?? null },
        ...(native ? { Capacitor: { isNativePlatform: () => true } } : {}),
    };
    vm.runInNewContext(code, { window });
    return replace;
};
const session = { 'sb-vps-auth-token': JSON.stringify({ access_token: 'a', refresh_token: 'r' }) };

describe('landing-redirect.js (página inicial do site)', () => {
    it('sem sessão, a raiz do site abre a landing', () => {
        expect(run()).toHaveBeenCalledWith('/about.html');
    });

    it('com sessão, abre o app', () => {
        expect(run({ storage: session })).not.toHaveBeenCalled();
    });

    it('sessão de outra chave ou inválida não conta', () => {
        expect(run({ storage: { 'outra-chave': 'x', 'sb-vps-auth-token': '{' } })).toHaveBeenCalledWith('/about.html');
    });

    it.each([
        ['link de recuperação de senha (?code=)', 'https://siges-app.com.br/?code=abc'],
        ['link direto de tela', 'https://siges-app.com.br/?screen=order&id=5'],
        ['hash na URL', 'https://siges-app.com.br/#access_token=x'],
        ['outra rota', 'https://siges-app.com.br/reset'],
        ['ambiente local', 'http://localhost:5173/'],
        ['desktop (Electron, file://)', 'file:///app/dist/index.html'],
    ])('não redireciona: %s', (_nome, url) => {
        expect(run({ url })).not.toHaveBeenCalled();
    });

    it('não redireciona no app Android/iOS (Capacitor)', () => {
        expect(run({ url: 'https://siges-app.com.br/', native: true })).not.toHaveBeenCalled();
    });

    it('o index.html carrega o script no <head>, antes do app', () => {
        const index = fs.readFileSync(path.join(__dirname, '../../index.html'), 'utf8');
        const head = index.slice(0, index.indexOf('</head>'));
        expect(head).toContain('<script src="/landing-redirect.js"></script>');
    });
});
