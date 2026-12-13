# Gestão de Contratos (acompanhamento) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tela de acompanhamento de contratos com indicadores, tabela de execução/saldo/prazo, alertas e detalhe somente leitura com abas.

**Architecture:** Uma view no Postgres (`v_contracts_management`, `security_invoker`) agrega o executado por contrato a partir das visitas (`orders_visits` → `orders.contract_id`). Um serviço em `services/companies/` expõe a view, com proxy no `dataService`. As telas leem via TanStack Query; o cálculo de indicadores e alertas fica em funções puras testáveis.

**Tech Stack:** React 19, TypeScript, TanStack Query, Supabase, Jest (node + ui).

**Spec:** `docs/superpowers/specs/2026-12-13-gestao-contratos-design.md`

## Global Constraints
- Responder e escrever textos de UI em pt-BR; imports relativos (alias `@/` só nos testes).
- Datas com `formatDateInBrazil` (`utils/formatters.ts`), nunca `toLocale*String`.
- Proxy no `dataService` no formato `nome: (...args: Parameters<typeof svc.nome>): ReturnType<typeof svc.nome> => svc.nome(...args)`; sem `.bind`.
- `useQuery` com chave começando por `'contracts-management'`; não alterar `networkMode`.
- Tela é somente leitura; edição continua no `ContractForm`. Sem aditivos/reajustes/medições.
- Limite de saldo baixo = 20% (constante `LOW_BALANCE_RATIO = 0.2`, chamada minha, ajustável).
- Janelas de vencimento: 30, 60 e 90 dias.
- Migration é aplicada manualmente pelo usuário; o banco vivo é a fonte da verdade (conferir colunas reais com o MCP `supabase-ro`).
- Verificação: `npx tsc --noEmit && npm test && npm run lint:eslint`.

## Review Focus
- Contrato sem `date_end` ou sem `total_value`: não quebra, mostra "—" e fica fora de alertas de prazo/saldo.
- Contrato com `total_value` 0 ou nulo: % executado não vira NaN/Infinity.
- Executado maior que o contratado: saldo negativo, barra limitada a 100%, sinalizado como estourado.
- Contrato vencido: semáforo "vencido", fora de "vencendo em N dias".
- Visitas excluídas (`is_deleted`) ou canceladas não entram no executado.
- Datas sem offset do banco tratadas como horário de São Paulo (virada de dia no vencimento).

---

### Task 1: Regra de executado e view no banco

**Files:**
- Create: `dev/supabase/migrations/<AAAAMMDD>_v_contracts_management.sql` (seguir o nome dos arquivos vizinhos em `dev/supabase/migrations/`)

**Interfaces:**
- Produces: view `public.v_contracts_management` com colunas `contract_id bigint, executed_value numeric, visits_count integer, last_visit_date timestamp, monthly jsonb` (`monthly` = `[{ "month": "YYYY-MM", "value": number }]`). Cada linha é um contrato.

- [ ] **Step 1: Descobrir a regra de "executado".** Com o MCP `supabase-ro`, listar os valores de `orders_visits.ov_status_id` e de `cfg_*statuses` correspondentes, e confirmar que `ov_total_value` é o total da visita (serviços + materiais + veículos). Registrar no topo do SQL, em comentário, quais status contam como executado (proposta: visitas aprovadas/concluídas, `is_deleted = false`). Se a regra for ambígua, parar e perguntar ao usuário.
- [ ] **Step 2: Escrever a view** `CREATE OR REPLACE VIEW public.v_contracts_management WITH (security_invoker = true)`: junta `orders_visits` a `orders` por `o_id`, filtra `is_deleted = false` e os status do Step 1, agrupa por `orders.contract_id`. Usar `timezone('America/Sao_Paulo', ...)` onde extrair o mês. Incluir `GRANT SELECT ... TO authenticated`.
- [ ] **Step 3: Validar no banco** (usuário aplica no SQL Editor; antes disso rodar o `SELECT` da view via `supabase-ro`). Esperado: um contrato conhecido tem `executed_value` igual à soma manual das suas visitas.
- [ ] **Step 4: Commit** `feat(contratos): view v_contracts_management`.

### Task 2: Cálculo de indicadores e alertas (funções puras)

**Files:**
- Create: `services/companies/contractsManagement.ts`
- Test: `services/companies/contractsManagement.test.ts`

**Interfaces:**
- Produces:
  - `type ContractManagementRow = { contractId: string; code: string | null; clientName: string | null; managerNames: string[]; isAvailable: boolean; dateStart: string | null; dateEnd: string | null; totalValue: number | null; executedValue: number; visitsCount: number; monthly: { month: string; value: number }[] }`
  - `const LOW_BALANCE_RATIO = 0.2`
  - `getBalance(row): number | null` (`totalValue - executedValue`, `null` sem `totalValue`)
  - `getExecutedRatio(row): number | null` (`null` se `totalValue` for nulo ou 0; não limitado a 1)
  - `getDeadlineStatus(row, now: Date): 'sem-prazo' | 'vencido' | 'ate-30' | 'ate-60' | 'ate-90' | 'ok'`
  - `getAlerts(row, now: Date): ('vencendo' | 'saldo-baixo' | 'sem-gestor' | 'estourado')[]`
  - `summarize(rows, now): { activeCount; totalValue; executedValue; balance; expiring30; expiring60; expiring90 }`

- [ ] **Step 1: Escrever os testes falhando.** Casos: `getExecutedRatio` com `totalValue` 0 e nulo retorna `null`; executado 120 de 100 retorna `1.2` e `getAlerts` inclui `'estourado'` e não `'saldo-baixo'`; contrato sem `dateEnd` dá `'sem-prazo'` e não gera `'vencendo'`; `dateEnd` ontem dá `'vencido'` e não conta em `expiring30`; `dateEnd` em 29 dias conta só em `expiring30`/`60`/`90` acumulado (30 ⊂ 60 ⊂ 90); saldo 19% gera `'saldo-baixo'`, 21% não; `managerNames` vazio gera `'sem-gestor'`; `summarize` só soma contratos com `isAvailable`.
- [ ] **Step 2: Rodar** `npx jest --config jest.config.cjs services/companies/contractsManagement.test.ts` — esperado: FAIL (módulo inexistente).
- [ ] **Step 3: Implementar** as funções acima. Comparar `dateEnd` pelo dia civil em America/Sao_Paulo (vence ao fim do dia), não pelo instante.
- [ ] **Step 4: Rodar o teste** — esperado: PASS.
- [ ] **Step 5: Commit** `feat(contratos): cálculo de indicadores e alertas`.

### Task 3: Serviço e proxy no dataService

**Files:**
- Modify: `services/companies/companiesService.ts`, `services/dataService.ts`
- Test: `services/companies/contractsManagement.test.ts` (acrescentar o mapper)

**Interfaces:**
- Consumes: `ContractManagementRow` (Task 2), view da Task 1, `contracts_managers`.
- Produces: `companiesService.getContractsManagement(): Promise<ContractManagementRow[]>`; proxy `dataService.getContractsManagement`. Também `mapContractManagementRow(raw): ContractManagementRow` exportada de `contractsManagement.ts`.

- [ ] **Step 1: Teste do mapper falhando:** `mapContractManagementRow` converte snake_case → camelCase, números vindos como string em `number`, `monthly` nulo em `[]`, `total_value` nulo em `null`.
- [ ] **Step 2: Rodar** — esperado: FAIL.
- [ ] **Step 3: Implementar o mapper** e `getContractsManagement` em `companiesService.ts`: lê `contracts` (ativos, `is_deleted = false`, com `clients`/empresa para o nome do cliente e gestores de `contracts_managers`) e a view da Task 1; junta por `contract_id`. Reaproveitar a consulta e o escopo por cliente de `getContracts`. Contratos sem linha na view têm executado 0.
- [ ] **Step 4: Adicionar o proxy** em `dataService.ts` junto aos demais `getContract*`.
- [ ] **Step 5: Rodar** `npx tsc --noEmit && npm test` — esperado: PASS.
- [ ] **Step 6: Commit** `feat(contratos): serviço getContractsManagement`.

### Task 4: Tela de gestão (painel, alertas, tabela)

**Files:**
- Create: `views/Contracts/ContractsManagement.tsx`, `views/Contracts/ContractsManagement.test.tsx`
- Modify: `app/routes.tsx`, `App.tsx` (tipo `Screen` e mapa `screen → tela`), `app/screenRoutes.ts` se for preciso rota por URL, entrada de menu/permissão

**Interfaces:**
- Consumes: `dataService.getContractsManagement`, `summarize`, `getAlerts`, `getDeadlineStatus`, `getExecutedRatio`, `getBalance`.
- Produces: `ContractsManagement: React.FC<{ onSelect: (contractId: string) => void }>`; tela `'contracts-management'`.

- [ ] **Step 1: Teste UI falhando** (mock do `dataService`): renderiza os cartões do painel com valores de `summarize`; tabela mostra % e saldo; contrato com `totalValue` nulo exibe "—"; filtro de vencimento "até 30 dias" esconde os demais; clicar numa linha chama `onSelect` com o id.
- [ ] **Step 2: Rodar** `npx jest --config jest.config.cjs views/Contracts/ContractsManagement.test.tsx` — esperado: FAIL.
- [ ] **Step 3: Implementar a tela** com `useQuery({ queryKey: ['contracts-management'], queryFn: () => dataService.getContractsManagement() })` e `useLiveInvalidation` (padrão de `views/Users/UsersList.tsx`). Painel no topo, faixa de alertas, tabela com filtros (status, cliente, vencimento) usando `PageHeader`, `StatusBadge` e `EmptyState`. Barra de execução limitada a 100%, vermelha se estourado.
- [ ] **Step 4: Registrar** com `lazyWithRetry` em `app/routes.tsx`, adicionar `'contracts-management'` ao tipo `Screen`, ao mapa de telas do `App.tsx` e à navegação. Proteger com permissão nova (`contracts_management`) seguindo o padrão `canView(...)`; avisar o usuário que a permissão precisa ser concedida ao perfil.
- [ ] **Step 5: Rodar** `npx tsc --noEmit && npm test && npm run lint:eslint` — esperado: PASS, sem erros de ESLint.
- [ ] **Step 6: Commit** `feat(contratos): tela de gestão de contratos`.

### Task 5: Detalhe com abas (somente leitura)

**Files:**
- Modify: `views/Contracts/ContractDetails.tsx`
- Create: `views/Contracts/ContractExecutionTab.tsx`
- Test: `views/Contracts/ContractExecutionTab.test.tsx`

**Interfaces:**
- Consumes: `ContractManagementRow`, `ContractDetails` atual (400 linhas; reaproveitar, não criar tela paralela).
- Produces: `ContractExecutionTab: React.FC<{ row: ContractManagementRow }>` com resumo e gráfico mensal de `monthly`.

- [ ] **Step 1: Ler `ContractDetails.tsx`** e listar o que já existe (serviços, gestores, avaliações). Só adicionar o que falta: aba **Resumo e execução** (primeira), mais as abas de visitas e veículos vinculados se ainda não existirem.
- [ ] **Step 2: Teste falhando:** `ContractExecutionTab` mostra contratado, executado, saldo e % ; com `monthly` vazio mostra estado vazio em vez de gráfico quebrado.
- [ ] **Step 3: Implementar** a aba, usando o gráfico já adotado no projeto (conferir o padrão em `views/Dashboards/`); `ContractDetails` busca a linha via `getContractsManagement` e a filtra pelo id.
- [ ] **Step 4: Rodar** `npx tsc --noEmit && npm test && npm run lint:eslint` — esperado: PASS.
- [ ] **Step 5: Commit** `feat(contratos): aba de execução no detalhe do contrato`.

### Task 6: Verificação final

- [ ] **Step 1:** Rodar `npx tsc --noEmit && npm test && npm run lint:eslint`; esperado: tudo verde.
- [ ] **Step 2:** `npm run dev`, abrir a tela e conferir no navegador: painel, filtros, alertas, detalhe, e um contrato sem prazo/valor. Informar o que foi visto.
- [ ] **Step 3:** Lembrar o usuário de aplicar a migration da Task 1 e conceder a permissão `contracts_management`.
