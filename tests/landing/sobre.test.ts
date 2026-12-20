import * as fs from 'fs';
import * as path from 'path';

const html = fs.readFileSync(path.join(__dirname, '../../public/sobre.html'), 'utf8');

describe('landing page /sobre.html', () => {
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
        expect(html).toContain('Instalar');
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
