# Plano — Opção de estilo "Astryx" (design system open source da Meta)

> Criado em 15/12/2026. Status: **F0 (piloto) implementado**; F1+ não iniciadas.

## 1. O que é o Astryx
`@astryxdesign/core` (React 19, MIT, beta — versão 0.7.x): 150+ componentes acessíveis, temas por tokens CSS
(`@astryxdesign/theme-neutral`), CSS pré-compilado (StyleX só em runtime, sem plugin de build), CLI e MCP
(`@astryxdesign/cli`). Docs: https://astryx.atmeta.com — `npx @astryxdesign/cli component <Nome>`.

## 2. Decisões
- **Opt-in, atrás de flag** `VITE_FEATURE_UI_ASTRYX=true` e só `isAdminSuper` (mesmo critério do visual Nubank).
  Quem não é super admin nunca baixa nada do Astryx.
- **Sem `reset.css`** do Astryx: o Tailwind já tem preflight; o reset duplicaria/brigaria.
- **Isolamento do CSS:** o Astryx tem chunk próprio (`astryx-vendor` em `vite.config.ts`), importado só dentro de
  `views/Dev/AstryxPilotScreen.tsx` (lazy). Verificado no build: o CSS do Astryx NÃO está no `index.html`.
- **Convive com o visual atual e o Nubank (`ui-v2`)**: o Astryx é um terceiro modo, não troca nenhum dos dois.
- Regras do projeto continuam valendo ao migrar: `PDFButton` vermelho, exclusão `danger` + `ConfirmDeleteModal`,
  datas com `formatDateInBrazil`.

## 3. Fases
| Fase | Entrega | Critério de pronto |
|---|---|---|
| F0 ✅ | Piloto: lista de Departamentos (dados reais, leitura) aberta pelo Perfil → "Astryx (piloto)" | tsc/eslint ok; build mostra CSS isolado |
| F1 | Avaliar no aparelho (claro/escuro, Android/PWA): tamanho, fonte, conflitos com Tailwind, offline | Decisão go/no-go do usuário |
| F2 | Tema SIGES (`astryx theme build`): azul da marca, raios, fonte Inter | tokens mapeados; contraste AA |
| F3 | Preferência "Estilo: Atual / Nubank / Astryx" no Perfil (hoje é a chave booleana `ui-v2`) | persistência igual ao `UiVersionContext` |
| F4 | Camada `components/ui/*`: `Button`, `Input`, `Modal`, `Card` escolhem Astryx por modo (como o `isV2`) | testes de equivalência v1×Astryx |
| F5 | Telas, uma a uma, começando por listagens | um commit por tela |
| F6 | Fontes/ícones offline (hoje `fonts.css` do tema empacota as fontes; checar no APK), remover o que sobrar | funciona sem rede |

## 4. Riscos / pontos de atenção
- **Beta (0.x):** a API pode mudar; fixar versão exata no `package.json` ao sair do piloto.
- **Peso:** chunk `astryx-vendor` ≈ 484 kB JS + 367 kB CSS (sem gzip), só carregado sob demanda. Em F4 o CSS passaria
  a ser global para quem usar o modo — medir impacto no APK e no offline.
- **Convivência com Tailwind:** CSS do Astryx usa `@layer`; o `index.css` do app não declara a ordem das camadas.
  Se na F1 algo destoar, declarar `@layer reset, theme, base, astryx-base, astryx-theme, components, utilities;`
  e/ou usar `@astryxdesign/core/tailwind-theme.css`.
- **Tema escuro:** o app usa classe `dark`; o Astryx usa `<Theme mode>` (no piloto vem de `isDarkMode`). O `Theme`
  raiz também escreve `data-theme` no `<html>` — checar se interfere no `dark` do app.
- **Ícones:** Astryx usa Lucide no tema neutro; o app usa Material Symbols.
- Não foi possível validar a aparência (sem navegador no ambiente do assistente).

## 5. Como testar o piloto
1. `.env.local`: `VITE_FEATURE_UI_ASTRYX=true` (já adicionado localmente; não versionado) e `npm run dev`.
2. Entrar como super admin → Perfil → botão "Astryx (piloto)".
3. Conferir: lista carrega, claro/escuro, botão Fechar e voltar do Android, e se o app atrás mudou de aparência
   depois de fechar (não deveria).
4. Produção: para liberar, `VITE_FEATURE_UI_ASTRYX=true` no `.env.production` + novo deploy (botão no Easypanel).
