import * as fs from 'fs';
import * as path from 'path';

const html = fs.readFileSync(path.join(__dirname, '../../public/about.html'), 'utf8');

describe('landing page /about.html', () => {
    it('é pt-BR, responsiva e tem título SIGES', () => {
        expect(html).toContain('lang="pt-BR"');
        expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
        expect(html).toMatch(/<title>[^<]*SIGES[^<]*<\/title>/);
    });

    it('mostra o logo com texto alternativo', () => {
        expect(html).toMatch(/<img src="\/siges_logo\.png" alt="SIGES"/);
    });

    it('leva ao login pelo botão "Entrar no SIGES"', () => {
        expect(html).toMatch(/<a [^>]*href="\/"[^>]*>\s*Entrar no SIGES\s*<\/a>/);
    });

    it.each(['Solicitações', 'Ordens de serviço', 'Visitas técnicas', 'Ativos', 'Almoxarifado', 'Equipes', 'Relatórios'])(
        'apresenta o módulo %s',
        (modulo) => {
            expect(html).toContain(modulo);
        },
    );

    it('mostra o uso offline e o fluxo SS → OS → Visita', () => {
        expect(html).toMatch(/offline/i);
        expect(html).toMatch(/SS[\s\S]*OS[\s\S]*Visita/);
    });

    it('ensina a instalar no Android, iPhone e computador', () => {
        expect(html).toMatch(
            /<a [^>]*href="https:\/\/play\.google\.com\/store\/apps\/details\?id=br\.com\.sigesapp"[^>]*>/,
        );
        const play = html.match(/<a [^>]*play\.google\.com[^>]*>/)![0];
        expect(play).toContain('target="_blank"');
        expect(play).toMatch(/rel="[^"]*noopener[^"]*"/);
        expect(html).toContain('Adicionar à Tela de Início');
        const pc = html.match(/<h3>Computador<\/h3>[\s\S]*?<\/div>/)![0];
        expect(pc).toMatch(/ícone <strong>Instalar<\/strong>/);
    });

    it('no iPhone manda abrir o sistema (/) antes de adicionar à Tela de Início', () => {
        const iphone = html.match(/<h3>iPhone<\/h3>[\s\S]*?<\/div>/)![0];
        expect(iphone).toMatch(/href="\/"[\s\S]*Adicionar à Tela de Início/);
        expect(iphone).not.toContain('Abra esta página');
    });

    it('botões e links do modo claro têm contraste AA (texto branco sobre #0e5eb0)', () => {
        const light = html.match(/:root\s*\{([^}]*)\}/)![1];
        expect(light).toContain('--btn-bg:#0e5eb0');
        expect(light).toContain('--on-btn:#ffffff');
        expect(light).toContain('--link:#0e5eb0');
        expect(html).toMatch(/\.btn-primary\s*\{[^}]*background:var\(--btn-bg\)[^}]*color:var\(--on-btn\)/);
        expect(html).toMatch(/\.btn-primary:hover\s*\{[^}]*background:var\(--btn-hover\)[^}]*color:var\(--on-btn\)/);
        expect(html).toMatch(/\ba\s*\{\s*color:var\(--link\)/);
    });

    it('cartões viram uma coluna em tela de 360px, sem largura fixa maior', () => {
        expect(html).toMatch(/\.grid\s*\{[^}]*grid-template-columns:repeat\(auto-fit, minmax\(220px, 1fr\)\)/);
        const fixed = [...html.matchAll(/(?<![-\w])(?:min-)?width:\s*(\d+)px/g)].map((m) => Number(m[1]));
        expect(fixed.every((px) => px <= 320)).toBe(true);
    });

    it('logo reserva espaço (width/height) para não pular ao carregar', () => {
        expect(html).toMatch(/<img src="\/siges_logo\.png" alt="SIGES" width="48" height="48"/);
    });

    it('usa o mesmo nome e theme-color do manifest do app', () => {
        const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '../../public/manifest.json'), 'utf8'));
        expect(html).toContain(`<title>${manifest.name.replace(' - ', ' — ')}</title>`);
        expect(html).toContain(`<meta name="theme-color" content="${manifest.theme_color}">`);
    });

    it('service worker guarda /about.html para abrir sem internet', () => {
        const sw = fs.readFileSync(path.join(__dirname, '../../public/sw.js'), 'utf8');
        const precache = sw.match(/const PRECACHE_URLS = \[([^\]]*)\]/)![1];
        expect(precache).toContain("'/about.html'");
    });

    it('tem link para exclusão de conta', () => {
        expect(html).toContain('href="/excluir-conta.html"');
    });

    it('usa o azul do app e tem modo escuro', () => {
        expect(html).toContain('#137fec');
        expect(html).toContain('prefers-color-scheme: dark');
    });

    it('não carrega scripts nem recursos externos', () => {
        expect(html).not.toMatch(/<script/i);
        expect(html).not.toMatch(/src="https?:/i);
        expect(html).not.toMatch(/<link [^>]*href="https?:/i);
    });
});
