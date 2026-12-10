# Custos em Análise Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Separar em Gestão > Visitas os custos a enviar (Pendentes) dos já enviados (Em Análise).

**Architecture:** Novo filtro `costs-waiting` ao lado de `costs-pending`, com a mesma regra no
navegador, no filtro da lista (PostgREST) e no RPC. `costs-pending` passa a ser só nulo/`pending`.

**Tech Stack:** React 19, TypeScript, Jest, Supabase (Postgres), worker `hermes-mcp`.

**Spec:** [docs/superpowers/specs/2026-12-09-custos-em-analise-design.md](../specs/2026-12-09-custos-em-analise-design.md)

## Global Constraints

- Pendentes: `ov_costs_status` nulo ou `pending`. Em Análise: `waiting`. Só etapa 5 não arquivada.
- Chaves: filtro `costs-waiting`, resumo `costsWaiting`, rótulo "Custos em Análise", ícone `hourglass_top`, âmbar (`text-amber-500`).
- Ordem: Custos Rejeitados, Custos Pendentes, Custos em Análise, Aprovada.
- Migration é aplicada à mão pelo usuário no SQL Editor.

## Review Focus

- App novo com RPC antigo: Pendentes ainda incluiria `waiting` e Em Análise ficaria zerado. Aplicar a migration antes do deploy; `normalizeVisitsSummary` não pode quebrar sem a chave (teste na Task 1).
- Pendentes + Em Análise marcados juntos: lista e apropriações trazem os dois (teste na Task 1).
- Visita arquivada com `waiting`: não entra em Em Análise (teste na Task 1).
- Todas as opções marcadas uma a uma = sem filtro, agora contando `costs-waiting` (Task 2, os três arrays de ids).

---

### Task 1: Regra de resumo no navegador e filtro da lista

**Files:**
- Modify: `utils/visitsDashboardSummary.ts`, `services/core/dashboardService.ts:447`
- Test: `utils/visitsDashboardSummary.test.ts`

**Interfaces:**
- Produces: `VisitsDashboardSummary.costsWaiting: CountTotal`; valor de seleção `'costs-waiting'`.

- [ ] **Step 1: Testes.** No teste existente `seleção: custos pendentes/rejeitados...`, a asserção com `'waiting'` passa a esperar `false`. Acrescentar:

```ts
it('custos em análise: só waiting, separado de pendentes', () => {
    const r = [...rows,
        { id: '6', ovProcessingId: 5, ovCostsStatus: 'waiting', totalValue: 70 },
        { id: '7', ovProcessingId: 5, ovCostsStatus: 'waiting', isFiled: true, totalValue: 5 },
    ];
    const only = computeVisitsSummary(r, { isAll: false, selection: ['costs-waiting'] });
    expect(only.costsWaiting).toEqual({ count: 1, total: 70 });
    expect(only.costsPending).toEqual({ count: 2, total: 50 });
    expect(only.appropriationIds).toEqual(['6']);
    expect(only.selection.count).toBe(1);
    const both = computeVisitsSummary(r, { isAll: false, selection: ['costs-pending', 'costs-waiting'] });
    expect(both.appropriationIds).toEqual(['3', '5', '6']);
});

it('RPC antigo sem costsWaiting vira zero', () => {
    expect(normalizeVisitsSummary({}).costsWaiting).toEqual({ count: 0, total: 0 });
});
```

- [ ] **Step 2:** `npx jest --config jest.config.cjs utils/visitsDashboardSummary.test.ts` — esperado: FALHA.
- [ ] **Step 3: Implementar.** `isCostsPending` = nulo ou `pending`; `costsWaiting` no tipo, no vazio, no cálculo e no normalizador. Em `matchesAppropriation`, depois de `'5'`: se `costs-pending` ou `costs-waiting` estiver marcado, vale a união dos grupos marcados entre esses dois; `costs-rejected` fica como está.
- [ ] **Step 4:** Em `dashboardService.ts`, `costs-pending` usa `or(ov_costs_status.is.null,ov_costs_status.eq.pending)`; novo ramo `costs-waiting`: `and(ov_processing_id.eq.5,or(ov_is_filed.is.null,ov_is_filed.eq.false),ov_costs_status.eq.waiting)`. Atualizar o comentário do tipo `processingSelection` (linha ~348).
- [ ] **Step 5:** Repetir o Step 2 — esperado: PASSA.

### Task 2: Card na tela

**Files:**
- Modify: `views/Dashboards/OrdersVisitsDashboardAdmin.tsx` (linhas ~264, ~460, ~609, ~1166)

**Interfaces:**
- Consumes: `summary.costsWaiting`, `'costs-waiting'`.

- [ ] **Step 1:** Acrescentar `'costs-waiting'` aos três arrays de ids.
- [ ] **Step 2:** `StatCard` logo após o de Pendentes, igual a ele, com os valores das Global Constraints.
- [ ] **Step 3:** `npx tsc --noEmit` — esperado: sem erros.

### Task 3: RPC

**Files:**
- Create: `dev/supabase/migrations/20261244_dashboard_summary_custos_em_analise.sql`

- [ ] **Step 1:** Copiar a função inteira de `20261243_dashboard_summary_arquivada_exige_aprovada.sql` (`CREATE OR REPLACE`, mesmos grants) e alterar: variável `v_cw boolean := 'costs-waiting' = ANY (v_sel)`; `costs-pending` em `sel`, `appr` e `costsPending` vira `(costs IS NULL OR costs = 'pending')`; `sel` ganha o ramo `v_cw ... costs = 'waiting'`; `appr` usa, quando `v_cp OR v_cw`, a união dos grupos marcados; nova chave `costsWaiting`. Cabeçalho: reverter reaplicando a 20261243.
- [ ] **Step 2:** Conferir o diff contra a 20261243: só essas mudanças (`diff` dos dois arquivos).

### Task 4: Agente do WhatsApp

**Files:**
- Modify: `workers/hermes-mcp/src/tools.ts:407`

- [ ] **Step 1:** Trocar `custos_pendentes_aprovacao` por `custos_pendentes_envio` (`s.costsPending`) e acrescentar `custos_em_analise` (`s.costsWaiting`), mesmo formato.
- [ ] **Step 2:** `grep -rn "custos_pendentes_aprovacao" workers` — esperado: vazio. Typecheck do worker com o script do `package.json` dele.

### Task 5: Verificação

- [ ] **Step 1:** `npx tsc --noEmit && npm test && npm run lint:eslint` — esperado: testes passam, 0 erros de ESLint.
- [ ] **Step 2:** Entregar ao usuário, nesta ordem: aplicar a migration, publicar o app, publicar o worker. Commit só quando o usuário pedir.
