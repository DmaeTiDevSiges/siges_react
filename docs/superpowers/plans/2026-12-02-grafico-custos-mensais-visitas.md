# Gráfico de custos mensais (dashboard de visitas) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gráfico de linhas (Aprovado × Arquivado por mês, 12 meses) à direita do campo Período em Gestão › Visitas, com tooltip no hover.

**Architecture:** Função pura de agregação mensal + método leve em `dashboardService` (mesmos filtros de `getOrdersVisitsView`, janela própria de 12 meses) exposto via `dataService`, consumido por `useQuery`; componente SVG próprio.

**Tech Stack:** React 19, TS, TanStack Query, Jest/Testing Library, SVG (sem nova biblioteca).

**Spec:** `docs/superpowers/specs/2026-12-02-grafico-custos-mensais-visitas-design.md`

## Global Constraints

- Imports relativos (alias `@/` só em testes). Componente em `components/ordersVisits/`, serviço em `services/`.
- Datas com `formatDateInBrazil` (nunca `toLocale*String`); timestamps sem offset = horário de São Paulo.
- `dataService`: proxy no formato `nome: (...args: Parameters<typeof svc.nome>): ReturnType<typeof svc.nome> => svc.nome(...args)`.
- Leitura via `useQuery` (chave começa por `'visits-monthly-costs'`); não alterar `networkMode: 'always'`.
- Sem migration, sem nova dependência. Verificação: `npx tsc --noEmit && npm test && npm run lint:eslint`.

## Review Focus

- Visita aprovada em dez/2025 e arquivada em jan/2026 → cada valor no seu mês (virada de ano).
- Arquivada sem `ov_started_at` ou com `ov_total_value` nulo → conta 0, sem quebrar.
- Contrato sem nenhuma visita nos 12 meses → 12 pontos zerados, não gráfico quebrado.
- Timestamp 23:30 de 31/out (SP) não pode cair em nov por conversão UTC.
- Falha de rede/consulta → estado de erro discreto, sem derrubar o dashboard.

## Suposições a confirmar na Task 2 (ler o código/MCP `supabase-ro`)

- Valor = `ov_total_value`; data da visita = `ov_started_at`; arquivado = `ov_is_filed = true` agrupado por `ov_approved_filed_at`.
- **Aprovado** = `ov_processing_id = 5` com `ov_costs_status = 'approved'` (confirmar o valor real e se visitas arquivadas continuam com processing 5; se não, aprovado inclui arquivadas, pois o gráfico compara os dois totais). Excluir `ov_is_deleted` e `is_canceled`.

---

### Task 1: Agregação mensal pura

**Files:**
- Create: `utils/monthlyCosts.ts`
- Test: `utils/monthlyCosts.test.ts`

**Interfaces:**
- Produces:
  - `type MonthlyCostPoint = { month: string /* 'YYYY-MM' */; approved: number; filed: number; count: number }`
  - `buildMonthRange(endDate: string /* 'YYYY-MM-DD' */, months = 12): string[]` — meses ascendentes terminando no mês de `endDate`.
  - `aggregateMonthlyCosts(rows: { ov_total_value: number | null; ov_started_at: string | null; ov_is_filed: boolean | null; ov_approved_filed_at: string | null; isApproved: boolean }[], months: string[]): MonthlyCostPoint[]`

- [ ] **Step 1: Testes** (nomes e asserts): `buildMonthRange('2026-10-31')` tem 12 itens, primeiro `'2025-11'`, último `'2026-10'`; `aggregateMonthlyCosts` com aprovada dez/2025 + arquivada jan/2026 → `approved` em `'2025-12'` e `filed` em `'2026-01'`; valor nulo conta 0; `'2026-10-31T23:30:00'` fica em `'2026-10'`; meses sem dados vêm com `{approved:0, filed:0, count:0}`; linhas fora da janela são ignoradas; `count` = visitas aprovadas no mês.
- [ ] **Step 2:** `npx jest --config jest.config.cjs utils/monthlyCosts.test.ts` → FAIL (módulo inexistente).
- [ ] **Step 3: Implementar** as duas funções em `utils/monthlyCosts.ts`; extrair o mês por fatiamento da string (`slice(0,7)`), sem `new Date` (evita fuso).
- [ ] **Step 4:** mesmo comando → PASS.
- [ ] **Step 5: Commit** `feat(visitas): agregação mensal de custos aprovados e arquivados`.

### Task 2: Serviço + proxy no dataService

**Files:**
- Modify: `services/core/dashboardService.ts` (extrair o bloco de `applyFilter` de `getOrdersVisitsView` para `applyVisitsViewFilters(query, filters)` reutilizável; adicionar método)
- Modify: `services/dataService.ts` (proxy perto da linha 387)
- Test: `services/core/dashboardService.monthlyCosts.test.ts`

**Interfaces:**
- Consumes: `aggregateMonthlyCosts`, `buildMonthRange` (Task 1); tipo de filtros de `getOrdersVisitsView` (ver linha ~257).
- Produces: `dashboardService.getMonthlyCostsByContract(filters: <mesmo tipo de filtros de getOrdersVisitsView sem datas/processingSelection>, endDate: string): Promise<MonthlyCostPoint[]>` e proxy `dataService.getMonthlyCostsByContract`.

- [ ] **Step 1: Teste** com supabase mockado (seguir o padrão dos testes de serviço vizinhos): a consulta seleciona só `ov_total_value, ov_started_at, ov_is_filed, ov_approved_filed_at, ov_processing_id, ov_costs_status`, aplica `o_contract_id` e filtros, exclui `ov_is_deleted`/`is_canceled`, usa janela `or(ov_started_at no intervalo, ov_approved_filed_at no intervalo)` dos 12 meses; erro do supabase → lança (para o `useQuery` mostrar erro).
- [ ] **Step 2:** rodar o teste → FAIL.
- [ ] **Step 3: Implementar.** Extração do filtro sem mudar comportamento (testes existentes de `getOrdersVisitsView` devem continuar verdes); paginar por `.range` se passar de 1000 linhas (limite padrão do PostgREST) — loop até página incompleta. Mapear `isApproved` conforme as suposições acima.
- [ ] **Step 4:** `npx jest --config jest.config.cjs services/core` → PASS; `npx tsc --noEmit` limpo.
- [ ] **Step 5: Commit** `feat(visitas): serviço de custos mensais por contrato`.

### Task 3: Hook e componente do gráfico

**Files:**
- Create: `hooks/useMonthlyCostsChart.ts`, `components/ordersVisits/MonthlyCostsChart.tsx`
- Test: `components/ordersVisits/MonthlyCostsChart.test.tsx`

**Interfaces:**
- Consumes: `dataService.getMonthlyCostsByContract`, `MonthlyCostPoint`.
- Produces:
  - `useMonthlyCostsChart(filters: Record<string, unknown>, endDate: string, enabled: boolean)` → resultado do `useQuery`, chave `['visits-monthly-costs', filters, endDate]`.
  - `<MonthlyCostsChart points={MonthlyCostPoint[]} isLoading={boolean} isError={boolean} />`.

- [ ] **Step 1: Teste do componente:** com 12 pontos renderiza 2 `<path>` de série (aprovado/arquivado); `mouseMove`/`mouseEnter` sobre a área do mês mostra tooltip com mês (ex.: `out/2026`), "Aprovado", "Arquivado", "Diferença" e "visitas" com valores em R$ (`Intl` pt-BR, via helper de moeda já existente no projeto, procurar em `utils/formatters.ts`); `isLoading` mostra esqueleto; `isError` mostra "Gráfico indisponível"; todos zero mostra "Sem custos no período".
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3: Implementar** SVG responsivo (`viewBox`, largura 100% do container, altura ~64–72px alinhada ao campo Período, `min-width` ~280px); eixo Y compacto só no tooltip/extremos (R$ mil), rótulos X abreviados em pt-BR a partir de `'YYYY-MM'` (sem `Date`); cores do `design-system/MASTER.md` (aprovado = primary, arquivado = verde), modo escuro; hover por faixas verticais invisíveis por mês + linha-guia; acessível (`role="img"` com `aria-label` resumindo). Hook: `useQuery` com `enabled`, `staleTime` ~60s.
- [ ] **Step 4:** testes PASS.
- [ ] **Step 5: Commit** `feat(visitas): componente do gráfico de custos mensais`.

### Task 4: Integração no dashboard e invalidação

**Files:**
- Modify: `views/Dashboards/OrdersVisitsDashboardAdmin.tsx` (linha de Período ~1087–1125; `listParams` ~443)
- Test: ajustar/criar teste de integração leve se já houver teste do dashboard; senão cobrir via Task 3.

**Interfaces:**
- Consumes: `useMonthlyCostsChart`, `MonthlyCostsChart`; `appliedFilters`, `contractId`, `dateRange.end`.

- [ ] **Step 1:** na `div` que contém o Período, adicionar o gráfico em `flex-1 min-w-0` à direita (`hidden md:block`; em telas estreitas, abaixo do Período em largura total). Filtros do hook = `{ ...appliedFilters, contractId: [contractId] }` **sem** datas; `endDate = dateRange.end`; `enabled = !!contractId`.
- [ ] **Step 2:** após arquivamento em lote bem-sucedido, `queryClient.invalidateQueries({ queryKey: ['visits-monthly-costs'] })` (ver bloco "Arquivamento em lote" ~linha 610); incluir no `queryClient.clear()` já existente de logout (nada novo).
- [ ] **Step 3:** `npx tsc --noEmit && npm test && npm run lint:eslint` → tudo verde.
- [ ] **Step 4:** conferir no app (`npm run dev`): contrato único selecionado mostra 12 meses; trocar contrato/filtro atualiza; mudar período não altera o gráfico além do mês final; hover mostra tooltip; modo escuro e mobile ok.
- [ ] **Step 5: Commit** `feat(visitas): gráfico de custos mensais no dashboard`.
