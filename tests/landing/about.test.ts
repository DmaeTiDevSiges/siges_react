import * as fs from 'fs';
import * as path from 'path';
import { NATIVE_LOGIN_HANDOFF_KEY } from '../../services/core/nativeLoginHandoff';

const html = fs.readFileSync(path.join(__dirname, '../../public/about.html'), 'utf8');

const vars = (block: string) =>
    Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]));
const lightVars = vars(html.match(/:root\s*\{([^}]*)\}/)![1]);
const darkVars = { ...lightVars, ...vars(html.match(/prefers-color-scheme: dark\)\s*\{\s*:root\s*\{([^}]*)\}/)![1]) };

const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
};

describe('landing page /about.html', () => {
    it('é pt-BR, responsiva e tem título SIGES', () => {
        expect(html).toContain('lang="pt-BR"');
        expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1, interactive-widget=resizes-content">');
        expect(html).toMatch(/<title>[^<]*SIGES[^<]*<\/title>/);
    });

    it('mostra o logo com texto alternativo', () => {
        expect(html).toMatch(/<img src="\/siges_logo\.png" alt="SIGES"/);
    });

    it('mostra a tela do app no celular, com texto alternativo', () => {
        expect(html).toMatch(/<div class="phone"><img src="\/landing-phone\.webp" alt="[^"]+" width="648" height="1328">/);
        expect(fs.existsSync(path.join(__dirname, '../../public/landing-phone.webp'))).toBe(true);
    });

    it('leva ao login pelo botão "Entrar no SIGES"', () => {
        expect(html).toMatch(/<a [^>]*href="\/app"[^>]*>\s*Entrar no SIGES\s*<\/a>/);
    });

    describe('botões de instalação abaixo do "Entrar no SIGES"', () => {
        const block = [...html.matchAll(/\(function \(\) \{[\s\S]*?\n  \}\)\(\);/g)].map((m) => m[0]).find((b) => b.includes('cfg_app'))!;
        const run = async (body: unknown, native = false, userAgent = 'Mozilla/5.0 Chrome/140.0') => {
            const link = () => {
                const small = { textContent: 'Baixar para' };
                return { small, href: undefined as string | undefined, querySelector: () => small };
            };
            const box = { hidden: true };
            const android = link();
            const windows = link();
            const linux = link();
            const els: Record<string, unknown> = { downloads: box, 'download-android': android, 'download-windows': windows, 'download-linux': linux };
            const fetchMock = jest.fn(async () => ({ ok: Array.isArray(body), json: async () => body }));
            new Function('window', 'document', 'fetch', 'SUPABASE_URL', 'ANON_KEY', 'navigator', block)(
                { Capacitor: { isNativePlatform: () => native } }, { getElementById: (id: string) => els[id] }, fetchMock, '', '', { userAgent });
            await new Promise((r) => setImmediate(r));
            return { box, android, windows, linux };
        };

        it('ficam logo depois do botão de entrar, escondidos até saber que é navegador', () => {
            expect(html).toMatch(/Entrar na Comunidade<\/a>\s*<\/div>\s*<div class="downloads" id="downloads"[^>]* hidden>/);
            expect(html).toMatch(/id="download-android"[\s\S]*?<small>Baixar para<\/small> <b>Android<\/b>/);
            expect(html).toMatch(/id="download-windows"[\s\S]*?<small>Baixar para<\/small> <b>Windows<\/b>/);
            expect(html).toMatch(/id="download-linux"[\s\S]*?<small>Baixar para<\/small> <b>Linux <i>\.deb<\/i><\/b>/);
        });

        it('usam os links cadastrados em cfg_app', async () => {
            const { box, android, windows, linux } = await run([{ apk_url: 'https://x/a.apk', windows_url: 'https://x/s.exe', linux_deb_url: 'https://x/s.deb' }]);
            expect(box.hidden).toBe(false);
            expect(android.href).toBe('https://x/a.apk');
            expect(windows.href).toBe('https://x/s.exe');
            expect(linux.href).toBe('https://x/s.deb');
            expect(windows.small.textContent).toBe('Baixar para');
        });

        it('sem link do Windows e do Linux, eles aparecem como "Em breve"; o APK do app novo tem prioridade', async () => {
            const { box, android, windows, linux } = await run([{ apk_url: 'https://x/a.apk', new_apk_url: 'https://x/novo.apk', windows_url: null }]);
            expect(box.hidden).toBe(false);
            expect(android.href).toBe('https://x/novo.apk');
            expect(windows.href).toBeUndefined();
            expect(windows.small.textContent).toBe('Em breve para');
            expect(linux.href).toBeUndefined();
            expect(linux.small.textContent).toBe('Em breve para');
        });

        it('somem se a consulta falhar', async () => {
            expect((await run({ message: 'erro' })).box.hidden).toBe(true);
        });

        it('só aparecem no navegador: nem no app Android/iOS nem no desktop', async () => {
            const cfg = [{ apk_url: 'https://x/a.apk', windows_url: 'https://x/s.exe' }];
            expect((await run(cfg, true)).box.hidden).toBe(true);
            expect((await run(cfg, false, 'Mozilla/5.0 Chrome/140.0 Electron/42.3.2')).box.hidden).toBe(true);
        });
    });

    it('botões "Entrar" abrem o modal de login e mantêm href="/app" sem JavaScript', () => {
        const entrar = [...html.matchAll(/<a [^>]*>\s*Entrar(?: no SIGES)?\s*<\/a>/g)].map((m) => m[0]);
        expect(entrar.length).toBeGreaterThanOrEqual(3);
        entrar.forEach((a) => {
            expect(a).toContain('href="/app"');
            expect(a).toContain('data-login');
        });
    });

    it('modal de login tem empresa, usuário, senha e esqueci a senha', () => {
        const dialog = html.match(/<dialog [^>]*id="login-dialog"[\s\S]*?<\/dialog>/)![0];
        expect(dialog).toMatch(/aria-labelledby="login-title"/);
        expect(dialog).toMatch(/<button [^>]*id="login-company"[^>]*aria-haspopup="listbox"/);
        expect(dialog).toMatch(/<ul [^>]*id="login-company-list"[^>]*role="listbox"/);
        expect(dialog).toMatch(/<input [^>]*id="login-user"[^>]*autocomplete="username"[^>]*required/);
        expect(dialog).toMatch(/<input [^>]*id="login-password"[^>]*type="password"[^>]*autocomplete="current-password"[^>]*required/);
        expect(dialog).toMatch(/aria-label="Mostrar senha"/);
        expect(dialog).toMatch(/<a [^>]*href="\/app\?auth=forgot"[^>]*>Esqueci minha senha<\/a>/);
        expect(dialog).toMatch(/role="alert"/);
        expect(dialog).toMatch(/aria-label="Fechar"/);
    });

    it('recuperação de senha acontece no mesmo modal, sem sair da landing', () => {
        const dialog = html.match(/<dialog [^>]*id="login-dialog"[\s\S]*?<\/dialog>/)![0];
        expect(dialog).toMatch(/<a [^>]*id="login-forgot"[^>]*>Esqueci minha senha<\/a>/);
        expect(dialog).toMatch(/<button [^>]*id="forgot-back"[^>]*>Voltar para o login<\/button>/);
        expect(dialog).toMatch(/id="forgot-done"[^>]*role="status"[\s\S]*E-mail enviado!/);
        const script = html.match(/<script>([\s\S]*?)<\/script>/)![1];
        expect(script).toContain("'/auth/v1/recover'");
        expect(script).toContain("'Recuperar senha'");
        expect(script).toContain("'Enviar link'");
    });

    it('modal de login cabe em tela estreita e com o teclado aberto', () => {
        expect(html).toMatch(/\.login form \{[^}]*grid-template-columns:minmax\(0, 1fr\)/);
        expect(html).toMatch(/\.login \{[^}]*max-height:calc\(100dvh - 32px\)/);
        expect(html).toMatch(/@media \(max-height: 540px\) \{\s*\.login \{/);
    });

    it('login do modal grava a sessão na chave do supabase-js e abre o app', () => {
        const script = html.match(/<script>([\s\S]*?)<\/script>/)![1];
        expect(script).toContain("/auth/v1/token?grant_type=password");
        expect(script).toMatch(/'sb-' \+ new URL\(SUPABASE_URL\)\.hostname\.split\('\.'\)\[0\] \+ '-auth-token'/);
        expect(script).toContain("localStorage.setItem('last_company_id'");
        expect(script).toContain('is_logged_out_with_visit');
        expect(script).toContain("email_sufix");
        expect(script).toMatch(/v_companies\?select=[^']*img_file_path,img_file_name/);
        expect(script).toMatch(/li\.appendChild\(avatar\(c\)\)/);
        expect(script).toMatch(/location\.(assign|replace)\('\/app'\)/);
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

    it('agrupa as funcionalidades em uma seção, com link no menu', () => {
        const sec = html.match(/<section id="funcionalidades"[\s\S]*?\n<\/section>/)![0];
        for (const id of ['dados-tecnicos', 'meu-painel', 'disponibilidade', 'seguir-ss', 'preventivas']) {
            expect(sec).toContain(`<article id="${id}"`);
        }
        expect(html).toContain('href="#funcionalidades"');
    });

    it('apresenta os dados técnicos customizáveis por tipo de ativo', () => {
        const specs = html.match(/<article id="dados-tecnicos"[\s\S]*?<\/article>/)![0];
        expect(specs).toMatch(/Campos por tipo de ativo/);
        expect(specs).toMatch(/número com unidade e casas decimais[^<]*data[^<]*sim ou não[^<]*lista de opções/i);
        expect(specs).toMatch(/obrigatório/);
        expect(specs).toMatch(/Nome gerado sozinho/);
    });

    it('apresenta o Meu Painel com demandas em andamento e relatórios de visita pendentes', () => {
        const panel = html.match(/<article id="meu-painel"[\s\S]*?<\/article>/)![0];
        expect(panel).toMatch(/Programação de hoje, na ordem/);
        expect(panel).toMatch(/Demandas em andamento<\/b>[^<]*autorizados[^<]*agendados[^<]*suspensos/);
        expect(panel).toMatch(/Relatórios de visita pendentes<\/b>[^<]*rascunho[^<]*rejeitadas/);
    });

    it('apresenta o registro de disponibilidade do equipamento com imagem anexada', () => {
        const sec = html.match(/<article id="disponibilidade"[\s\S]*?<\/article>/)![0];
        expect(sec).toMatch(/Foto anexada e marcada<\/b>[^<]*galeria[^<]*caneta, seta, círculo ou texto/);
        expect(sec).toMatch(/indisponível, o motivo é obrigatório/);
        expect(sec).toMatch(/distância até a unidade/);
    });

    it('apresenta favoritar a SS para receber o atendimento em tempo real', () => {
        const sec = html.match(/<article id="seguir-ss"[\s\S]*?<\/article>/)![0];
        expect(sec).toMatch(/favoritá-la[^<]*tempo real/);
        expect(sec).toMatch(/Aviso quando o técnico começa/);
        expect(sec).toMatch(/Aviso quando a visita termina/);
        expect(sec).toMatch(/OS em atendimento/);
        expect(sec).toMatch(/Visita encerrada/);
    });

    it('apresenta o planejamento das preventivas e o cronograma', () => {
        const sec = html.match(/<article id="preventivas"[\s\S]*?<\/article>/)![0];
        expect(sec).toMatch(/Planos de manutenção por tipo de ativo<\/b>[^<]*seções e atividades[^<]*checklist/);
        expect(sec).toMatch(/O ano inteiro em um cronograma/);
        expect(sec).toMatch(/concluído, em andamento, aberto ou suspenso/);
    });

    it('não tem a seção de instalação do app', () => {
        expect(html).not.toContain('id="install"');
        expect(html).not.toContain('href="#install"');
        expect(html).not.toMatch(/play\.google\.com/);
        expect(html).not.toMatch(/iPhone/);
    });

    it.each(['claro', 'escuro'])('texto, links e botões têm contraste AA no modo %s', (modo) => {
        const v = modo === 'claro' ? lightVars : darkVars;
        expect(contrast(v['--text'], v['--bg'])).toBeGreaterThanOrEqual(4.5);
        expect(contrast(v['--muted'], v['--bg'])).toBeGreaterThanOrEqual(4.5);
        expect(contrast(v['--link'], v['--bg'])).toBeGreaterThanOrEqual(4.5);
        expect(contrast(v['--on-btn'], v['--btn-bg'])).toBeGreaterThanOrEqual(4.5);
        expect(contrast(v['--on-btn'], v['--btn-hover'])).toBeGreaterThanOrEqual(4.5);
        expect(html).toMatch(/\.btn-primary\s*\{[^}]*background:var\(--btn-bg\)[^}]*color:var\(--on-btn\)/);
        expect(html).toMatch(/\.btn-primary:hover\s*\{[^}]*background:var\(--btn-hover\)/);
        expect(html).toMatch(/\ba\s*\{\s*color:var\(--link\)/);
    });

    it('o número do topo mostra SS, OS e Visita e tem leitura para leitor de tela', () => {
        const hero = html.match(/<p class="ticket"[\s\S]*?<\/p>/)![0];
        expect(hero).toMatch(/aria-label="[^"]*solicitação 42[^"]*ordem 1[^"]*visita 01[^"]*"/);
        expect(hero).toMatch(/42[\s\S]*SS[\s\S]*1[\s\S]*OS[\s\S]*2026[\s\S]*01[\s\S]*Visita/);
    });

    it('anima só o número do topo e respeita quem pede menos movimento', () => {
        expect(html).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[^@]*animation:\s*none/);
        expect(html).toMatch(/:focus-visible\s*\{[^}]*outline/);
    });

    it('usa a fonte do app (Inter), servida do próprio site', () => {
        const urls = [...html.matchAll(/url\('(\/fonts\/[^']+\.woff2)'\)/g)].map((m) => m[1]);
        expect(urls.length).toBeGreaterThanOrEqual(3);
        urls.forEach((u) => expect(fs.existsSync(path.join(__dirname, '../../public', u))).toBe(true));
        expect(html).toMatch(/font-family:\s*'Inter'/);
        expect(html).not.toMatch(/Barlow/);
    });

    it('cartões viram uma coluna em tela de 360px, sem largura fixa maior', () => {
        const small = html.match(/@media \(max-width: 560px\)\s*\{([\s\S]*?)\n  \}/)![1];
        expect(small).toMatch(/\.flow\s*\{\s*grid-template-columns:minmax\(0, 1fr\)/);
        const tablet = html.match(/@media \(max-width: 960px\)\s*\{([\s\S]*?)\n  \}/)![1];
        expect(tablet).toMatch(/\.features\s*\{\s*grid-template-columns:minmax\(0, 1fr\)/);
        expect(html).toMatch(/@media \(max-width: 600px\)\s*\{\s*\.modules\s*\{\s*grid-template-columns:minmax\(0, 1fr\)/);
        const fixed = [...html.matchAll(/(?<![-\w])(?:min-)?width:\s*(\d+)px/g)].map((m) => Number(m[1]));
        expect(fixed.every((px) => px <= 320)).toBe(true);
    });

    it('logo reserva espaço (width/height) para não pular ao carregar', () => {
        expect(html).toMatch(/<img src="\/siges_logo\.png" alt="SIGES" width="50" height="50"/);
    });

    it('não mostra a linha de plataformas (Android, Navegador, Computador) abaixo do botão', () => {
        expect(html).not.toContain('class="platforms"');
        expect(html).not.toMatch(/\.platforms\b/);
    });

    it('usa o nome oficial "Sistema Gerenciador de Serviços" no app, no manifest e na landing', () => {
        const official = 'Sistema Gerenciador de Serviços';
        const read = (f: string) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');
        expect(JSON.parse(read('public/manifest.json')).name).toBe(`SIGES - ${official}`);
        expect(html).toContain(`<title>SIGES — ${official}</title>`);
        expect(read('index.html')).toContain(`<title>SIGES - ${official}</title>`);
        expect(read('components/shell/SplashScreen.tsx')).toContain(official);
        for (const f of ['index.html', 'public/about.html', 'components/shell/SplashScreen.tsx', 'README.md']) {
            expect(read(f)).not.toMatch(/Sistema (Integrado )?de Gestão/);
        }
    });

    it('usa o nome oficial no cabeçalho dos relatórios em PDF', () => {
        const dir = path.join(__dirname, '../../components/reports');
        const sources = fs.readdirSync(dir).filter((f) => f.endsWith('.tsx')).map((f) => fs.readFileSync(path.join(dir, f), 'utf8'));
        expect(sources.filter((s) => s.includes('SIGES - Sistema Gerenciador de Serviços'))).toHaveLength(6);
        for (const source of sources) expect(source).not.toMatch(/Siges - |Sistema (Integrado )?de Gestão/);
    });

    it('usa o mesmo nome e theme-color do manifest do app', () => {
        const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '../../public/manifest.json'), 'utf8'));
        expect(html).toContain(`<title>${manifest.name.replace(' - ', ' — ')}</title>`);
        expect(html).toContain(`<meta name="theme-color" content="${manifest.theme_color}">`);
    });

    it('depois de entrar pelo modal, abre o app em /app', () => {
        expect(html).toContain("location.assign('/app')");
    });

    it('no app Android/iOS, entrega a sessão na chave que o app lê e abre a raiz do pacote', () => {
        expect(html).toContain(`native ? '${NATIVE_LOGIN_HANDOFF_KEY}' : STORAGE_KEY`);
        expect(html).toContain("if (native) { location.replace(chosen ? chosen.replace('/app', '/') : '/'); return; }");
    });

    it('service worker guarda a página inicial (landing) para abrir sem internet', () => {
        const sw = fs.readFileSync(path.join(__dirname, '../../public/sw.js'), 'utf8');
        const precache = sw.match(/const PRECACHE_URLS = \[([^\]]*)\]/)![1];
        expect(precache).toContain("'/'");
    });

    it('apresenta a atualização em tempo real (ordens, visitas, equipe e avisos)', () => {
        const field = html.match(/<ul class="features">[\s\S]*?<\/ul>/)![0];
        expect(field).toMatch(/Em tempo real<\/b>[^<]*ordens[^<]*visitas[^<]*equipe[^<]*avisos[^<]*sem recarregar/);
    });

    it('apresenta a programação diária com arrastar e soltar', () => {
        const modules = html.match(/<dl class="modules">[\s\S]*?<\/dl>/)![0];
        expect(modules).toMatch(/Programação diária<\/dt><dd>[^<]*[Aa]rraste[^<]*equipes[^<]*<\/dd>/);
    });

    it('apresenta o encaminhamento às empresas parceiras', () => {
        const modules = html.match(/<dl class="modules">[\s\S]*?<\/dl>/)![0];
        expect(modules).toMatch(/Empresas parceiras<\/dt><dd>[^<]*[Ee]ncaminh[^<]*<\/dd>/);
    });

    it('apresenta o monitoramento em tempo real da disponibilidade dos ativos', () => {
        const modules = html.match(/<dl class="modules">[\s\S]*?<\/dl>/)![0];
        expect(modules).toMatch(/Disponibilidade dos ativos<\/dt><dd>[^<]*em campo[^<]*tempo real[^<]*<\/dd>/);
    });

    it('apresenta os filtros de pesquisa', () => {
        const field = html.match(/<ul class="features">[\s\S]*?<\/ul>/)![0];
        expect(field).toMatch(/Filtros de pesquisa<\/b>[^<]*contrato[^<]*unidade[^<]*setor/);
    });

    it('avatar da empresa fica na margem direita do cabeçalho, depois do botão Entrar', () => {
        const header = html.match(/<header class="top">[\s\S]*?<\/header>/)![0];
        const brand = header.match(/<div class="brand-group">[\s\S]*?<\/div>/)![0];
        expect(brand).not.toContain('company-avatar');
        expect(header).toMatch(/data-login>Entrar<\/a>\s*<img class="company" id="company-avatar"[^>]*>\s*<\/nav>/);
    });

    it('não tem a seção de telas do app (nem link no menu nem imagens)', () => {
        expect(html).not.toContain('id="screens"');
        expect(html).not.toContain('href="#screens"');
        expect(html).not.toContain('/screenshots/');
        expect(html).not.toMatch(/\.shots?\b/);
        expect(fs.existsSync(path.join(__dirname, '../../public/screenshots'))).toBe(false);
    });

    it('tem link para exclusão de conta', () => {
        expect(html).toContain('href="/excluir-conta.html"');
    });

    it('tem link para a política de privacidade, e a página existe', () => {
        expect(html).toContain('href="/privacidade.html"');
        const policy = fs.readFileSync(path.join(__dirname, '../../public/privacidade.html'), 'utf8');
        expect(policy).toContain('br.com.sigesapp');
        expect(policy).toContain('inclusive com o aplicativo fechado');
        expect(policy).toContain('href="/excluir-conta.html"');
    });

    it('a política tem versão em inglês com as mesmas seções, ligada à versão em português', () => {
        const read = (name: string) => fs.readFileSync(path.join(__dirname, '../../public', name), 'utf8');
        const pt = read('privacidade.html');
        const en = read('privacy.html');
        const count = (text: string, tag: string) => text.split(`<${tag}>`).length;
        expect(en).toContain('<html lang="en">');
        expect(en).toContain('even when the app is closed');
        expect(en).toContain('href="/privacidade.html"');
        expect(pt).toContain('href="/privacy.html"');
        expect(count(en, 'h2')).toBe(count(pt, 'h2'));
        expect(count(en, 'li')).toBe(count(pt, 'li'));
    });

    it.each(['privacidade.html', 'privacy.html'])('%s mostra o e-mail de contato sem a ocultação do Cloudflare', (name) => {
        const page = fs.readFileSync(path.join(__dirname, '../../public', name), 'utf8');
        expect(page).toMatch(/<!--email_off--><a href="mailto:[^"]+@[^"]+">[^<]+<\/a><!--\/email_off-->/);
    });

    it('o endereço com erro de digitação (/privaciy.html) leva à política em inglês', () => {
        const conf = fs.readFileSync(path.join(__dirname, '../../nginx.conf'), 'utf8');
        expect(conf).toMatch(/location = \/privaciy\.html \{\s*return 302 https:\/\/siges-app\.com\.br\/privacy\.html;\s*\}/);
    });

    it('usa as cores do app (index.css) e tem modo escuro', () => {
        expect(lightVars['--brand']).toBe('#137fec');
        expect(lightVars['--bg']).toBe('#f1f5f9');
        expect(lightVars['--surface']).toBe('#ffffff');
        expect(darkVars['--bg']).toBe('#101922');
        expect(darkVars['--surface']).toBe('#1b2531');
        expect(html).not.toContain('#f2c230');
        expect(html).toContain('prefers-color-scheme: dark');
    });

    it('scripts: /open-app.js e /seasonal.js no <head> e o do avatar da empresa 1 (view pública v_companies); nada externo', () => {
        expect(html.match(/<script src="[^"]*"><\/script>/g)).toEqual(['<script src="/open-app.js"></script>', '<script src="/seasonal.js"></script>']);
        const scripts = [...html.matchAll(/<script\b(?![^>]*src=)([^>]*)>([\s\S]*?)<\/script>/gi)];
        expect(scripts).toHaveLength(1);
        expect(scripts[0][1]).not.toMatch(/src=/i);
        expect(scripts[0][2]).toContain('/rest/v1/v_companies?id=eq.1');
        expect(html).toMatch(/<img class="company" id="company-avatar"[^>]*width="46" height="46"[^>]*hidden>/);
        expect(html).not.toMatch(/src="https?:/i);
        expect(html).not.toMatch(/<link [^>]*href="https?:/i);
    });
});
