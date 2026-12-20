# Landing page do SIGES — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Página estática `/about.html` apresentando o SIGES à equipe interna, com acesso ao login e à instalação.

**Architecture:** Um único HTML com CSS inline em `public/` (copiado como está pelo Vite e servido direto pelo nginx), no mesmo padrão de `public/excluir-conta.html`. Um teste Jest (projeto node) lê o arquivo e verifica conteúdo e links obrigatórios.

**Tech Stack:** HTML5 + CSS (variáveis, `prefers-color-scheme`, grid), Jest/ts-jest.

**Spec:** `docs/superpowers/specs/2026-12-19-pagina-apresentacao-design.md`

## Global Constraints

- Texto em pt-BR; `<html lang="pt-BR">`; público = equipe interna (sem chamada comercial).
- Sem JS, sem fontes ou CSS externos; só imagens locais (`/siges_logo.png`).
- Cores: primária `#137fec`, escura `#0e5eb0`; modo claro e escuro via `prefers-color-scheme`.
- Responsivo, celular primeiro (`<meta name="viewport" content="width=device-width, initial-scale=1">`).
- Não alterar app React, `nginx.conf`, `sw.js`, manifest.

## Review Focus

- Tela estreita (360px): cartões viram uma coluna, sem rolagem horizontal → teste checa media query/grid `auto-fit` e ausência de larguras fixas > 360px.
- Modo escuro: texto legível → teste checa bloco `@media (prefers-color-scheme: dark)` com variáveis.
- Links de saída: Play Store abre em nova aba com `rel="noopener"` → teste.
- Imagem sem carregar: logo tem `alt="SIGES"` → teste.
- Usuário já logado clicando "Entrar no SIGES" vai para `/` (app decide) → teste do `href="/"`.

---

### Task 1: Página `public/about.html` + teste

**Files:**
- Create: `public/about.html`
- Test: `tests/landing/about.test.ts`

**Interfaces:** nenhuma (arquivo estático).

- [ ] **Step 1: Escrever o teste** `tests/landing/about.test.ts` — lê `public/about.html` com `fs.readFileSync(path.join(__dirname, '../../public/about.html'), 'utf8')` e verifica:
  - `lang="pt-BR"` e meta viewport;
  - `<title>` contém `SIGES`;
  - `<img src="/siges_logo.png" alt="SIGES"`;
  - link `href="/"` com texto `Entrar no SIGES`;
  - os 7 módulos: `Solicitações`, `Ordens de serviço`, `Visitas técnicas`, `Ativos`, `Almoxarifado`, `Equipes`, `Relatórios`;
  - `offline` (diferencial) e o fluxo contendo `SS`, `OS`, `Visita`;
  - link `https://play.google.com/store/apps/details?id=br.com.sigesapp` com `target="_blank"` e `rel="noopener"`;
  - texto de instalação pelo navegador para iPhone (`Adicionar à Tela de Início`) e computador (`Instalar`);
  - link `/excluir-conta.html`;
  - `prefers-color-scheme: dark`, `#137fec`;
  - nenhum `<script` e nenhum `http` em `src=`/`<link` (sem recursos externos).
- [ ] **Step 2: Rodar e ver falhar** — `npx jest --config jest.config.cjs tests/landing/about.test.ts` → FAIL (ENOENT).
- [ ] **Step 3: Escrever `public/about.html`** com as seções do spec: topo (logo, frase, botão), módulos em cartões (textos de `docs/manual/01-introducao.md`), diferenciais, fluxo SS → OS → Visita → Relatório, instalar (Android/iPhone/computador), rodapé (dúvidas com o administrador do SIGES + exclusão de conta). Grid `repeat(auto-fit, minmax(220px, 1fr))`.
- [ ] **Step 4: Rodar e ver passar** — mesmo comando → PASS. Depois `npx tsc --noEmit && npm test && npm run lint:eslint` → tudo verde.
- [ ] **Step 5: Conferir no navegador** — `npm run dev`, abrir `http://localhost:5173/about.html` em 360px e desktop, claro e escuro.
- [ ] **Step 6: Commit** só dos dois arquivos:
  `git add -- public/about.html tests/landing/about.test.ts && git commit -m "feat(landing): página /about.html para a equipe interna" -- public/about.html tests/landing/about.test.ts`
