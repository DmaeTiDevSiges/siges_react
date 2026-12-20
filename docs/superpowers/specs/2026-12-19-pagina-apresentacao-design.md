# Landing page do SIGES — desenho (curto)

## Intenção
Página de apresentação do SIGES para a **equipe interna** (técnicos, líderes, gestores,
almoxarifes): mostrar o que o sistema faz, como instalar e como entrar. Não é página de
venda — não tem "fale conosco" comercial.

## Objetivos / não-objetivos
- Objetivo: em 1 tela o colaborador entende o que é e chega ao login ou à instalação.
- Não-objetivo: mudar a raiz do domínio, mexer no app React, PWA, Capacitor ou deep links.
- Anti-objetivo: página pesada ou que dependa do bundle do app / de login.

## Abordagens consideradas
1. **HTML estático em `public/` (escolhida)** — igual a `public/excluir-conta.html`;
   o nginx serve o arquivo direto (`try_files $uri`), o service worker é network-first
   para navegação, então não interfere. Leve e independente do app.
2. Tela React dentro do app — carregaria o bundle inteiro e passaria pelo fluxo de login.
3. Mover o app para `/app` e landing na raiz — mexe em PWA, deep links e Capacitor; risco alto.

## Desenho
- Arquivo: `public/about.html` (URL `/about.html`), CSS inline, sem JS de terceiros, sem fontes externas.
- Seções:
  1. **Topo**: logo (`/siges_logo.png`), frase do que o SIGES resolve, botão "Entrar no SIGES" (`/`).
  2. **Módulos** em cartões: Solicitações, Ordens de serviço, Visitas técnicas, Ativos,
     Almoxarifado, Equipes, Relatórios (textos do `docs/manual/01-introducao.md`).
  3. **Diferenciais**: funciona offline em campo (sincroniza ao voltar), fotos e relatórios
     em PDF, QR/NFC nos ativos, roda no celular, navegador e computador.
  4. **Fluxo** SS → OS → Visita → Relatório/aprovações.
  5. **Instalar**: Android (Play Store `br.com.sigesapp`); iPhone e computador instalando
     pelo navegador (PWA, "Adicionar à tela inicial" / "Instalar app").
  6. **Rodapé**: dúvidas com o administrador do SIGES, link para `/excluir-conta.html`.
- Visual: azul do app (`#137fec` / `#0e5eb0`), modo claro e escuro, responsivo (celular primeiro).

## Decisões minhas (corrigíveis)
- Sem capturas de tela por enquanto: não há imagens prontas no repo; dá para incluir depois.
- Sem link de App Store nem instalador desktop (Electron): não há link público conhecido;
  iPhone/computador vão pelo PWA.

## Redesenho visual (19/12/2026)
- Peça principal: o número de um serviço (`42.1.2026.01`), em letra grande, com as etapas SS, OS e Visita marcadas por faixas azuis. É a única animação da página, e ela desliga para quem pede menos movimento.
- Mesma identidade do app (pedido do usuário: a primeira versão, com cores da logo e Barlow, não combinava). Tokens de `index.css`: fundo `#f1f5f9` / `#101922`, superfície `#ffffff` / `#1b2531`, linha `#e2e8f0` / `#1e293b`, texto `#0f172a` / `#f8fafc`, marca `#137fec`. O botão usa `#1a6fd1`, o azul do app com contraste AA para texto branco. O texto secundário usa `#475569` no claro para passar 4.5:1. O contraste é conferido por teste.
- Fonte Inter, a do app, servida de `public/fonts/` (OFL).
- Layout alinhado à esquerda, com o título da seção à esquerda. O conteúdo fica em superfícies com cantos de 16px e os botões com cantos de 12px, como no app.
