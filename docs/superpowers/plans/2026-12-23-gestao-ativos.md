# Gestão de Ativos — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aba Gestão > Ativos, com Visão geral, Falhas e Custos, mostrando equipamentos que voltam a falhar e quanto custam.

**Architecture:** Duas funções de leitura no Postgres aplicam permissão, escopo por contrato, classificação e custos. Um utilitário puro em TypeScript calcula retornos, prestadoras e agrupamentos. A tela usa `useQuery` sobre o `dataService`.

**Tech Stack:** React 19, TypeScript, TanStack Query, Tailwind, Supabase (Postgres), Jest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-23-gestao-ativos-design.md` · **Modelo:** https://claude.ai/artifact/5t1T5W9goeGJssmTrpGtBZ

## Global Constraints

- Textos, comentários e documentos em português; arquivos de código, ids e variáveis em inglês.
- Imports relativos no app. Nenhuma query em `dataService.ts`: só proxy tipado.
- Datas exibidas com `formatDateInBrazil`; dinheiro com `formatCurrency`; hoje com `getBrazilDateInputValue`.
- Falha: `CORRETIVA`, `AJUSTES CORRETIVOS` (`corrective`); `VANDALISMO`, `ERRO OPERACAO`, `MATERIAL ESTRANHO` (`other`).
- Não é equipamento: tipos `DIVERSOS` e `EDIFICACAO`.
- Prazos de retorno: 30, 60, 90 dias; padrão 30. Percentual por prestadora só a partir de 5 reparos.
- Período padrão: últimos 12 meses. Data de referência: `ov_started_at`.
- Migration aplicada **pelo usuário** no SQL Editor; depois dela, reiniciar o container `rest`.
- Sem escrita, sem mudança no modo offline e sem mudança no fluxo da OS.
- Commits só com autorização do usuário; terminar com `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Antes de começar

A pasta principal tem alterações não commitadas de outra frente (orçamentos, filtros, R2), inclusive em `App.tsx`,
e a migration `20261282`. Não misturar: trabalhar em uma worktree na branch `feat/gestao-ativos`, a partir de `main`.
A Tarefa 6 toca `App.tsx`; ao juntar as frentes, o conflito esperado são listas de telas vizinhas.

## Review Focus

1. Usuário com a permissão, mas sem nenhum contrato: vê a tela vazia, nunca os dados de todos. (Tarefa 1)
2. OS sobrepostas no mesmo ativo (uma longa e outra curta dentro dela): não geram retorno. (Tarefa 2)
3. Falha anterior ao início do período seguida de falha dentro dele: conta como retorno. (Tarefa 2)
4. Período anterior com zero: o card não mostra "Infinity%" nem "NaN%". (Tarefa 2)
5. Migration ainda não aplicada ou celular sem internet: mensagem com "Tentar de novo", não tela em branco. (Tarefa 4)

## Arquivos

| Arquivo | Responsabilidade |
|---|---|
| `dev/supabase/migrations/20261283_assets_management.sql` (+ `_DOWN`, `_TESTE`) | Colunas, permissão e funções |
| `types/assetsManagement.ts` | Tipos da frente |
| `utils/assetsManagement.ts` (+ `.test.ts`) | Regras puras |
| `services/assets/assetsManagementService.ts` (+ `.test.ts`) | Chamadas ao banco |
| `views/Assets/AssetsManagementScreen.tsx` (+ `.test.tsx`) | Permissão, filtros, abas, consulta |
| `components/assets/management/OverviewTab.tsx`, `FailuresTab.tsx`, `CostsTab.tsx` | Uma aba cada |
| `components/assets/management/AssetFailuresPanel.tsx` | Painel lateral do ativo |
| `components/assets/management/OrdersBreakdownModal.tsx` | OS que formaram um total |
| `App.tsx`, `app/routes.tsx`, `app/screenBack.ts`, `DashboardTabs`, `Sidebar`, `BottomNav`, `useHomeShortcuts` | Navegação |

---

### Tarefa 1: Banco

**Files:** Create `dev/supabase/migrations/20261283_assets_management.sql`, `..._DOWN.sql`, `..._TESTE.sql`

**Interfaces — Produces:**

```sql
fn_assets_management(p_start date, p_end date, p_contract_ids bigint[] DEFAULT NULL) RETURNS jsonb
-- { failures: [{assetId, assetName, unitName, typeName, brand, orderId, orderMask, startedAt, endedAt,
--               cause, kind: 'corrective'|'other', providerId, providerName, cost}],
--   costs: [{assetId, assetName, unitId, unitName, typeName, brand, isEquipment, cost}],
--   alerts: [{id, assetId, assetName, unitName, description, createdAt}],
--   previousCost: number, ordersWithoutCause: number }
fn_assets_management_orders(p_start date, p_end date, p_contract_ids bigint[], p_group text, p_key text)
  RETURNS jsonb  -- { total: number, items: [{orderId, orderMask, startedAt, assetName, unitName, cause, cost}] }
-- p_group: 'all' | 'asset' | 'unit' | 'type' | 'brand' | 'other' (não equipamento) | 'no_cause'
```

- [ ] **Passo 1: Escrever o TESTE**, no formato de `20261266_revert_financial_approval_TESTE.sql` (tudo em transação com `ROLLBACK`, funções `pg_temp.confere/recusa/entra`). Criar os dados dentro da transação e conferir:
  - sem a permissão `dashboard_assets`: recusa com `Sem permissão para ver a Gestão de Ativos.` nas duas funções;
  - com permissão e sem contrato: `failures`, `costs` e `alerts` vazios, `previousCost = 0`;
  - gestor do contrato A não recebe OS do contrato B, nem passando B em `p_contract_ids`;
  - super admin recebe também OS sem contrato;
  - OS com duas visitas no mesmo ativo gera 1 falha, com `startedAt` da primeira, `endedAt` da última e custo somado;
  - causa preventiva e tipo `DIVERSOS` não aparecem em `failures`; `DIVERSOS` aparece em `costs` com `isEquipment = false`;
  - visita cancelada, excluída ou com `ov_costs_status = 'rejected'`: cancelada e excluída somem; a rejeitada mantém a falha com custo 0;
  - soma de `fn_assets_management_orders(..., 'all', NULL)` igual à soma de `costs`.
- [ ] **Passo 2: Escrever a migration**, em `BEGIN/COMMIT`:
  - `cfg_orders_causes_reasons.failure_kind text NULL CHECK (failure_kind IN ('corrective','other'))`; preencher por `upper(btrim(description))`; `RAISE EXCEPTION` se alguma das 5 causas não existir;
  - `cfg_assets_types.is_equipment boolean NOT NULL DEFAULT true`; `false` nos dois tipos; `RAISE EXCEPTION` se algum não existir;
  - rota `dashboard_assets`, `'/dashboard_assets'`, `'Ativos (Gestão - aba Ativos)'`, ícone `monitoring`, filha de `orders`, `order_index` 36, com o `setval` e o `ON CONFLICT` de `20261273_dashboard_orders_budgets_route.sql`;
  - as duas funções: `STABLE`, `SECURITY INVOKER`, `SET search_path = public, pg_temp`, `REVOKE` de `PUBLIC, anon`, `GRANT` para `authenticated, service_role`;
  - permissão: `fc_has_route_permission('dashboard_assets','view')`, senão `RAISE EXCEPTION ... ERRCODE '42501'`;
  - escopo: `fc_is_admin_super()` vê tudo; os demais, só `orders.contract_id` em `contracts_managers` (`manager_id` = `users.id` de `auth.uid()`, papel `manager`/`viewer`, não excluído), sempre em interseção com `p_contract_ids`;
  - base: `orders_visits_assets` → `orders_visits` → `orders`, sem excluídos nem cancelados, `ov_started_at` não nulo;
  - `failures` começa em `p_start - (p_end - p_start + 1) - 90` dias, para calcular o período anterior e retornos na borda; `costs` só no período; `previousCost` no período anterior de mesma duração;
  - custo: `orders_visits_assets.total_value`, 0 quando a visita está rejeitada;
  - em `costs` e na quebra por unidade, usar a unidade da OS (`orders.unit_id`); em `failures`, `alerts` e nome do ativo, a unidade atual do ativo;
  - `ordersWithoutCause`: OS distintas do período em equipamento, com causa nula ou `(DESCONHECIDA)`;
  - alertas: abertos e não excluídos, de ativo atendido no período dentro do escopo ou cuja OS está no escopo; super admin sem filtro de contrato vê todos;
  - `items` da segunda função: mais recentes primeiro, no máximo 200; `total` é a contagem completa.
- [ ] **Passo 3: Escrever o DOWN:** remove funções, acessos da rota em `cfg_profiles_access`, rota e colunas.
- [ ] **Passo 4: Usuário aplica**, um passo por vez: migration → `TESTE` → reiniciar `rest`. Esperado: aviso `TESTE OK`. Não seguir para a Tarefa 7 sem isso; as Tarefas 2 a 6 não dependem do banco.
- [ ] **Passo 5: Commit** `feat(ativos): funções e permissão da Gestão de Ativos`

### Tarefa 2: Regras de falha, retorno e custo

**Files:** Create `types/assetsManagement.ts`, `utils/assetsManagement.ts`, `utils/assetsManagement.test.ts`

**Interfaces — Produces:**

```ts
// types/assetsManagement.ts — campos iguais ao jsonb da Tarefa 1; ids são string
export type ReturnWindow = 30 | 60 | 90;
export type CostGroup = 'asset' | 'unit' | 'type' | 'brand';
export interface AssetFailure { /* campos de failures */ }
export interface AssetCost { /* campos de costs */ }
export interface AssetOpenAlert { /* campos de alerts */ }
export interface AssetsManagementData { failures: AssetFailure[]; costs: AssetCost[]; alerts: AssetOpenAlert[]; previousCost: number; ordersWithoutCause: number }
export type OrdersBreakdownGroup = CostGroup | 'all' | 'other' | 'no_cause';
export interface OrdersBreakdown { total: number; items: { orderId: string; orderMask: string; startedAt: string; assetName: string; unitName: string; cause: string; cost: number }[] }

// utils/assetsManagement.ts — datas de período em 'AAAA-MM-DD'
export interface Period { start: string; end: string }
export interface FailureEvent extends AssetFailure { gapDays: number | null; isReturn: boolean }
export interface AssetFailureRow { assetId: string; assetName: string; unitName: string; typeName: string; brand: string; failures: number; returns: number; averageGap: number | null; cost: number; events: FailureEvent[] }
export interface ProviderRow { providerId: string; name: string; repairs: number; returned: number; percent: number | null }
export interface AttentionItem { assetId: string; assetName: string; unitName: string; recentFailures: number; daysSinceLast: number | null; alertDays: number | null }
export const defaultPeriod: (today: string) => Period;
export const previousPeriod: (period: Period) => Period;
export const failureRows: (failures: AssetFailure[], period: Period, window: ReturnWindow) => AssetFailureRow[];
export const providerRows: (failures: AssetFailure[], period: Period, window: ReturnWindow, today: string) => ProviderRow[];
export const causeCounts: (failures: AssetFailure[], period: Period) => { cause: string; count: number }[];
export const attentionItems: (data: AssetsManagementData, today: string) => AttentionItem[];
export const costRows: (costs: AssetCost[], group: CostGroup) => { key: string; name: string; cost: number }[];
export const costTotals: (costs: AssetCost[]) => { total: number; equipment: number; other: number };
export const variation: (current: number, previous: number) => number | null;
```

Algoritmo de retorno, que as assinaturas não determinam: por ativo, ordenar por `startedAt` e juntar em **episódios**.
Uma OS entra no episódio atual se o dia de início for menor ou igual ao maior dia de término dele; senão abre outro.
`gapDays` = dias corridos entre o término do episódio anterior e o início do novo, só na primeira OS do episódio.
`isReturn` = `gapDays` entre 1 e o prazo. Usar todas as falhas recebidas para montar episódios e contar só as do período.

- [ ] **Passo 1: Testes que falham** (`f(assetId, start, end, extra?)` monta uma falha):

```ts
const year = { start: '2026-01-01', end: '2026-12-31' };
const returns = (list: AssetFailure[], window: ReturnWindow = 30) => failureRows(list, year, window)[0].returns;

it('conta retorno no limite do prazo e não um dia depois', () => {
    expect(returns([f('1', '2026-03-01', '2026-03-01'), f('1', '2026-03-31', '2026-03-31')])).toBe(1);
    expect(returns([f('1', '2026-03-01', '2026-03-01'), f('1', '2026-04-01', '2026-04-01')])).toBe(0);
    expect(returns([f('1', '2026-03-01', '2026-03-01'), f('1', '2026-04-01', '2026-04-01')], 60)).toBe(1);
});
it('mesmo dia e OS sobrepostas são um problema só', () => {
    expect(returns([f('1', '2026-03-01', '2026-03-01'), f('1', '2026-03-01', '2026-03-02')])).toBe(0);
    const list = [f('1', '2026-03-01', '2026-03-20'), f('1', '2026-03-05', '2026-03-06'), f('1', '2026-03-15', '2026-03-15')];
    expect(failureRows(list, year, 30)[0]).toMatchObject({ failures: 3, returns: 0, averageGap: null });
});
it('falha anterior ao período gera retorno, mas não é contada', () => {
    const [row] = failureRows([f('1', '2025-12-20', '2025-12-20'), f('1', '2026-01-05', '2026-01-05')], year, 30);
    expect(row).toMatchObject({ failures: 1, returns: 1, averageGap: 16 });
});
it('prestadora: retorno é da OS anterior, só corretivas, com prazo completo', () => {
    const list = [
        f('1', '2026-03-01', '2026-03-01', { providerId: 'A', providerName: 'A' }),
        f('1', '2026-03-10', '2026-03-10', { providerId: 'B', providerName: 'B' }),
        f('2', '2026-03-01', '2026-03-01', { providerId: 'A', providerName: 'A' }),
        f('2', '2026-03-10', '2026-03-10', { providerId: 'B', providerName: 'B', kind: 'other' }),
        f('3', '2026-12-20', '2026-12-20', { providerId: 'A', providerName: 'A' }),
    ];
    const rows = providerRows(list, year, 30, '2026-12-31');
    expect(rows.find(r => r.providerId === 'A')).toMatchObject({ repairs: 2, returned: 1, percent: null });
    expect(rows.find(r => r.providerId === 'B')).toMatchObject({ repairs: 1, returned: 0, percent: null });
});
it('variação sem base anterior é nula', () => {
    expect(variation(10, 0)).toBeNull();
    expect(variation(15, 10)).toBe(50);
});
```

  Também, com os mesmos auxiliares: `percent` é 20 com 5 reparos e 1 retorno; `failureRows` ordena por retornos, falhas e custo; `attentionItems` inclui 2 falhas em 90 dias e alerta de 31 dias, exclui 1 falha e alerta de 30 dias, ordena por falhas e devolve no máximo 10; `costRows` ignora `isEquipment: false`, soma o mesmo ativo em duas unidades e usa `Sem marca` para marca vazia; `costTotals` separa `other`; `defaultPeriod('2026-12-23')` é `2025-12-24` a `2026-12-23`; `previousPeriod` tem a mesma quantidade de dias e termina na véspera.
- [ ] **Passo 2:** `npx jest --config jest.config.cjs utils/assetsManagement.test.ts` → FALHA (módulo inexistente).
- [ ] **Passo 3:** Implementar. Diferença de dias por data de calendário em UTC, sem horas.
- [ ] **Passo 4:** Mesmo comando → PASSA.
- [ ] **Passo 5: Commit** `feat(ativos): regras de falha, retorno e custo`

### Tarefa 3: Serviço

**Files:** Create `services/assets/assetsManagementService.ts` (+ `.test.ts`); Modify `services/dataService.ts`

**Interfaces — Consumes:** funções da Tarefa 1, tipos da Tarefa 2. **Produces**, no serviço e como proxy no `dataService`:

```ts
getAssetsManagement(period: Period, contractIds: string[]): Promise<AssetsManagementData>
getAssetsManagementOrders(period: Period, contractIds: string[], group: OrdersBreakdownGroup, key: string | null): Promise<OrdersBreakdown>
```

- [ ] **Passo 1: Testes**, com `supabase.rpc` simulado: chama `fn_assets_management` com `{ p_start, p_end, p_contract_ids }`; lista vazia envia `null`; ids enviados como número; ids recebidos viram string e custos viram número; erro do banco é lançado; resposta nula vira listas vazias e zeros.
- [ ] **Passo 2:** `npx jest --config jest.config.cjs services/assets/assetsManagementService.test.ts` → FALHA.
- [ ] **Passo 3:** Implementar o serviço e os dois proxies, no formato `nome: (...args: Parameters<...>): ReturnType<...> => svc.nome(...args)`.
- [ ] **Passo 4:** Mesmo comando e `npx tsc --noEmit` → PASSAM.
- [ ] **Passo 5: Commit** `feat(ativos): serviço da Gestão de Ativos`

### Tarefa 4: Tela, filtros e Visão geral

**Files:** Create `views/Assets/AssetsManagementScreen.tsx` (+ `.test.tsx`), `components/assets/management/OverviewTab.tsx`

**Interfaces — Consumes:** Tarefas 2 e 3. **Produces:**

```ts
interface AssetsManagementScreenProps { currentUser: User | null; onOpenOrder: (orderId: string) => void; onOpenAsset: (assetId: string) => void }
interface OverviewTabProps { data: AssetsManagementData; period: Period; window: ReturnWindow; today: string; onGoTo: (tab: 'failures' | 'costs') => void; onSelectAsset: (assetId: string) => void }
```

- [ ] **Passo 1: Testes de tela**, com os mocks de `OrderBudgetsDashboard.test.tsx`:
  - sem `dashboard_assets`: mostra `Seu perfil não tem permissão para ver a Gestão de Ativos.` e não consulta;
  - abre na Visão geral com o período dos últimos 12 meses e chama `getAssetsManagement` uma vez;
  - cards Falhas, Ativos com retorno, Custo total e Alertas abertos com valor e variação; sem base anterior, `sem comparação`; alertas mostram `situação de hoje`;
  - erro: `Não foi possível carregar a Gestão de Ativos.` e botão `Tentar de novo`, que consulta outra vez;
  - sem dados: `Nenhum equipamento precisa de atenção no momento.`;
  - escolher um contrato consulta de novo com o id dele;
  - card Falhas leva à aba Falhas; card Custo total, à aba Custos.
- [ ] **Passo 2:** `npx jest --config jest.config.cjs views/Assets/AssetsManagementScreen.test.tsx` → FALHA.
- [ ] **Passo 3:** Implementar. Copiar de `OrderBudgetsDashboard` os filtros (calendário em `Modal` + `DateRangePicker`, `FilterSelect`, `getContractsForVisitsDashboard`) e usar `TabsBar` e `StatCard`. `queryKey: ['assets-management', currentUser?.id, period, contractIds]`. O prazo de retorno e o ativo selecionado ficam no estado da tela, para valer nas três abas.
- [ ] **Passo 4:** Mesmo comando → PASSA.
- [ ] **Passo 5: Commit** `feat(ativos): tela Gestão de Ativos com Visão geral`

### Tarefa 5: Falhas, painel do ativo e Custos

**Files:** Create `components/assets/management/FailuresTab.tsx`, `CostsTab.tsx`, `AssetFailuresPanel.tsx`, `OrdersBreakdownModal.tsx`; Modify a tela e o teste da Tarefa 4

**Interfaces — Produces:**

```ts
interface FailuresTabProps { data: AssetsManagementData; period: Period; window: ReturnWindow; today: string; onWindowChange: (w: ReturnWindow) => void; onSelectAsset: (assetId: string) => void; onShowOrders: (group: OrdersBreakdownGroup, key: string | null, title: string) => void }
interface CostsTabProps { data: AssetsManagementData; period: Period; onShowOrders: FailuresTabProps['onShowOrders'] }
interface AssetFailuresPanelProps { row: AssetFailureRow | null; onClose: () => void; onOpenOrder: (orderId: string) => void; onOpenAsset: (assetId: string) => void }
interface OrdersBreakdownModalProps { request: { group: OrdersBreakdownGroup; key: string | null; title: string } | null; period: Period; contractIds: string[]; onClose: () => void; onOpenOrder: (orderId: string) => void }
```

- [ ] **Passo 1: Testes:**
  - trocar 30 por 60 dias muda os retornos na tabela **sem** nova chamada a `getAssetsManagement`;
  - prestadora com 4 reparos mostra a quantidade e `poucos reparos` no lugar do percentual; com 5, o percentual;
  - `N OS sem causa no período não entram na conta.` abre as OS do grupo `no_cause`;
  - tocar no ativo abre o painel (`role="dialog"`) com data, OS, custo, causa e prestadora de cada falha; `Abrir OS` e `Abrir ficha do ativo` chamam `onOpenOrder` e `onOpenAsset`; Esc fecha;
  - ativo em "Precisa de atenção" só por alerta, sem falhas: tocar chama `onOpenAsset` direto;
  - Custos alterna Ativo, Unidade, Tipo e Marca; `Não é equipamento (Diversos e Edificação)` aparece separado, e a soma fecha com o total;
  - tocar em um total abre as OS dele; com `total` 350 e 200 itens, mostra `Mostrando as 200 mais recentes de 350.`
- [ ] **Passo 2:** Comando da Tarefa 4 → FALHA.
- [ ] **Passo 3:** Implementar. O painel usa `createPortal`, `useBackToClose` e `useDialogA11y`; o modal usa `Modal` e `useQuery` só quando aberto. Tabela no computador e cartões no celular. Barras em `div` com largura em %.
- [ ] **Passo 4:** Mesmo comando → PASSA.
- [ ] **Passo 5: Commit** `feat(ativos): abas Falhas e Custos`

### Tarefa 6: Navegação

**Files:** Modify `App.tsx`, `app/routes.tsx`, `app/screenBack.ts`, `components/dashboards/DashboardTabs.tsx`, `components/shell/{Sidebar,BottomNav}.tsx`, `components/shell/useHomeShortcuts.ts`; Test `components/dashboards/DashboardTabs.assets.test.tsx`

- [ ] **Passo 1: Testes:** com `dashboard_assets`, a aba `Ativos` aparece depois de `Unidades` e abre `assets-management`; sem a permissão, não aparece. Quem só tem `dashboard_assets` vê o atalho Gestão, que abre `assets-management`.
- [ ] **Passo 2:** `npx jest --config jest.config.cjs components/dashboards/DashboardTabs.assets.test.tsx` → FALHA.
- [ ] **Passo 3:** Incluir a tela `assets-management` em todos os pontos onde existe `budgets-dashboard` (`grep -rn "budgets-dashboard\|dashboard_orders_budgets"`), sempre depois dele na ordem de prioridade; título `Gestão de Ativos`. Em `App.tsx`, `onOpenOrder` igual ao de Orçamentos, sem trocar a aba inicial da OS e com `setLastOrderSource('assets-management')`; `onOpenAsset` busca com `getAssetById` e chama `handleAssetSelect`. O voltar da OS e o da ficha retornam a `assets-management`.
- [ ] **Passo 4:** Mesmo comando → PASSA.
- [ ] **Passo 5: Commit** `feat(ativos): aba Ativos em Gestão`

### Tarefa 7: Conferência e entrega

- [ ] **Passo 1:** `npx tsc --noEmit && npm test && npm run lint:eslint && npm run build` → tudo passa.
- [ ] **Passo 2:** Com a migration aplicada, abrir a tela em 12 meses, sem filtro, como super admin. Conferir: falhas perto de 185 OS; anotar o número real de retornos em 30/60/90 (a consulta antiga deu 85/93/97, inflados por OS simultâneas); custo total igual ao de Gestão > Visitas no mesmo período, menos visitas rejeitadas e visitas sem ativo.
- [ ] **Passo 3:** Entrar como gestor de um só contrato e confirmar que só ele aparece. Conferir no celular, no tema escuro e o botão voltar do Android.
- [ ] **Passo 4:** Mostrar os números ao usuário **antes** de liberar a permissão aos perfis. Se os retornos forem poucos, decidir com ele se a reincidência continua em destaque.
- [ ] **Passo 5:** Registrar a tela em `docs/manual`. Abrir o PR só quando o usuário pedir. A publicação é pelo botão Deploy no Easypanel.
