<div align="center">
<img width="1200" height="475" alt="SIGES Banner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# SIGES — Sistema Integrado de Gestão de Serviços

SPA React (19 + TypeScript + Vite) para gestão de ordens de serviço, visitas técnicas,
ativos, unidades, materiais, clientes e equipes. Consome **Supabase self-hosted** (VPS
própria, sem Edge Functions) e é empacotada para **Android/iOS (Capacitor)** e
**desktop (Electron)**.

## Stack

- React 19 · TypeScript · Vite 7 · Tailwind CSS
- Supabase JS (Auth, Postgres, Realtime, Storage/CDN via Cloudflare R2 + imgproxy)
- Capacitor (mobile) · Electron (desktop)
- Jest + ts-jest (testes) · `tsc --noEmit` como lint

## Comandos

| Comando | Descrição |
|---------|-----------|
| `npm run dev` | Dev server (Vite) |
| `npm run build` | Build de produção (gera `public/app_version.txt`) |
| `npm run lint` | Typecheck (`tsc --noEmit`) |
| `npm test` | Testes (Jest, `jest.config.cjs`) |
| `npm run apk` / `npm run build:android` | APK / build Android (Capacitor) |
| `npm run electron:build` | Build desktop |
| `npm run db:backup` · `db:export` · `db:validate` | Scripts de banco (`scripts/`) |
| `npm run manual:build` | Manual de operação → `SIGES-Manual-Operacao.pdf` |

## Estrutura de pastas

Convenção do projeto: **manter camadas com subpastas de domínio** (set/2026).

```text
index.tsx            bootstrap da SPA
App.tsx              shell da app (estado global, mapa screen → tela)
app/routes.tsx       108 telas lazy (lazyWithRetry com retry de chunk)
components/          UI por domínio: ui/, shell/, assets/, dashboards/, users/, ...
views/               telas/páginas por domínio (Admin, Assets, Dashboards, Settings, ...)
services/            acesso a dados por domínio + fachada services/dataService.ts
hooks/               hooks compartilhados
contexts/            providers/contexts
utils/               funções puras e helpers
types/               tipos compartilhados (index.ts, manus.ts)
flows/               conversores/testes de fluxos gerados
design-system/       tokens e guias de UI (MASTER.md)
dev/                 migrations, schema e docs de infra (Supabase, R2, OSRM…)
docs/                docs de produto/fluxo + manual de operação
```

Regras rápidas (detalhes em `AGENTS.md`):

- Componente novo → `components/<domínio>/<Nome>.tsx`; tela nova → `views/<Domínio>/`.
- Query nova → `services/<domínio>/<nome>Service.ts`, com proxy tipado em
  `services/dataService.ts` (a fachada **não** recebe query direta).
- Imports **relativos** no código da app (`./`, `../`); o alias `@/` existe no Vite/tsconfig
  mas só é usado nos testes Jest (`moduleNameMapper`).
- Raiz do repo: apenas bootstrap, `App.tsx` e arquivos de configuração — nada de código solto.

## Documentação

- `AGENTS.md` — regras para agentes/colaboradores (arquitetura de serviços, estrutura de pastas, migrations Supabase)
- `dev/docs_project/PLANO_MELHORIAS_APP.md` — inventário, dívida técnica e roadmap de melhorias
- `dev/supabase/` — schema de referência, migrations e `SETUP_NOVO_VPS.md`
- `docs/manual/` — manual de operação (fonte do PDF)
