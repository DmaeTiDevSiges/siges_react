import * as fs from 'fs';
import * as path from 'path';
import * as vm from 'vm';

const code = fs.readFileSync(path.join(__dirname, '../../public/open-app.js'), 'utf8');

type Opts = { url?: string; storage?: Record<string, string> };
const run = ({ url = 'https://siges-app.com.br/', storage = {} }: Opts = {}) => {
    const u = new URL(url);
    const replace = jest.fn();
    const keys = Object.keys(storage);
    const window = {
        location: { pathname: u.pathname, search: u.search, hash: u.hash, replace },
        localStorage: { length: keys.length, key: (i: number) => keys[i] ?? null, getItem: (k: string) => storage[k] ?? null },
    };
    vm.runInNewContext(code, { window });
    return replace;
};
const session = { 'sb-vps-auth-token': JSON.stringify({ access_token: 'a', refresh_token: 'r' }) };

describe('open-app.js (landing na raiz do site)', () => {
    it('sem sessão, fica na landing', () => {
        expect(run()).not.toHaveBeenCalled();
    });

    it('com sessão, abre o app em /app', () => {
        expect(run({ storage: session })).toHaveBeenCalledWith('/app');
    });

    it('#entrar fica na landing mesmo com sessão guardada (evita ida e volta sem fim)', () => {
        expect(run({ url: 'https://siges-app.com.br/#entrar', storage: session })).not.toHaveBeenCalled();
    });

    it('link do e-mail de nova senha fica na landing, que abre o modal, mesmo com sessão guardada', () => {
        expect(run({ url: 'https://siges-app.com.br/?token_hash=t&type=recovery', storage: session })).not.toHaveBeenCalled();
    });

    it('sessão de outra chave ou inválida não conta', () => {
        expect(run({ storage: { 'outra-chave': 'x', 'sb-vps-auth-token': '{' } })).not.toHaveBeenCalled();
    });

    it.each([
        ['recuperação de senha (?code=)', '?code=abc', ''],
        ['token_hash de outro tipo', '?token_hash=t&type=invite', ''],
        ['recuperação de senha (hash)', '', '#access_token=x&type=recovery'],
        ['"Esqueci minha senha"', '?auth=forgot', ''],
        ['tela aberta por parâmetro', '?screen=users-tracker', ''],
    ])('leva para o app mantendo o link: %s', (_nome, search, hash) => {
        expect(run({ url: `https://siges-app.com.br/${search}${hash}` })).toHaveBeenCalledWith(`/app${search}${hash}`);
    });

    it.each([
        ['âncora da página', 'https://siges-app.com.br/#modulos'],
        ['parâmetro de campanha', 'https://siges-app.com.br/?utm_source=google'],
        ['landing fora da raiz (ambiente local)', 'http://localhost:5173/about.html?code=abc'],
    ])('fica na landing: %s', (_nome, url) => {
        expect(run({ url, storage: url.includes('localhost') ? session : {} })).not.toHaveBeenCalled();
    });

    it('a landing carrega o script no <head>', () => {
        const html = fs.readFileSync(path.join(__dirname, '../../public/about.html'), 'utf8');
        const head = html.slice(0, html.indexOf('</head>'));
        expect(head).toContain('<script src="/open-app.js"></script>');
    });

    it('o index.html (app) não manda mais para a landing', () => {
        const index = fs.readFileSync(path.join(__dirname, '../../index.html'), 'utf8');
        expect(index).not.toContain('landing-redirect.js');
    });

    it('o nginx serve a landing na raiz e redireciona /about.html', () => {
        const conf = fs.readFileSync(path.join(__dirname, '../../nginx.conf'), 'utf8');
        expect(conf).toMatch(/location = \/ \{[^}]*try_files \/about\.html/);
        expect(conf).toMatch(/location = \/about\.html \{[^}]*return 301 \//);
    });
});
