# Equipe com OS programada não fica indisponível — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Impedir, na tela e no banco, que equipe avaliável com OS programada num dia fique sem turno.

**Architecture:** Um gatilho adiado no calendário e uma checagem na gravação da programação garantem a regra no banco. A tela antecipa a recusa no card e passa a lançar o turno antes de programar ou autorizar.

**Tech Stack:** Supabase (plpgsql), React 19, TanStack Query, Jest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-29-equipe-com-os-disponivel-design.md`

## Global Constraints

- Regra só para equipe avaliável; OS de qualquer contrato conta.
- "Indisponível" = mês com lançamento no departamento e dia sem turno; mês sem lançamento programa livre.
- Turno primeiro, programação depois; falha no turno = não programa.
- Casos já existentes não travam o salvamento do dia.
- Migration aplicada manualmente, com `_DOWN` e `_TESTE`; imports relativos; textos em português.
- Antes de cada commit: `npx tsc --noEmit && npm test -- --maxWorkers=2 && npm run lint:eslint`.

## Review Focus

1. Quadro ou dia mudam enquanto o turno grava: a OS não pode ir para o dia ou contrato errado (Tarefa 3).
2. Confirmar o calendário do mês inteiro sem mexer em dias com OS: não pode haver falso erro (Tarefa 1, `_TESTE`).
3. Mesma equipe com dois líderes (duas colunas): OS em qualquer uma bloqueia o card (Tarefa 2).
4. Duplo clique em TN no aviso ou na autorização: uma única programação (Tarefa 3).
5. Disponibilidade que não carregou: a tela não bloqueia por engano; o banco decide (Tarefa 2).

---

### Task 1: Travas no banco

**Files:**
- Create: `dev/supabase/migrations/20261216_orders_daily_schedule_require_shift.sql`, `..._DOWN.sql`, `..._TESTE.sql`

**Interfaces:**
- Produces: erros com `ERRCODE = 'P0001'` e mensagens
  `Equipe % tem OS programada em % e não pode ficar sem turno.` e
  `Equipe % está sem turno em %. Lance TN ou TE antes de programar a OS %.` (datas `DD/MM/YYYY`).

- [ ] **Step 1:** Função `fn_teams_shifts_calendar_require_shift()` (`SECURITY DEFINER`, `search_path = public, pg_temp`) e `CREATE CONSTRAINT TRIGGER trg_teams_shifts_calendar_require_shift AFTER DELETE OR UPDATE ON public.teams_shifts_calendar DEFERRABLE INITIALLY DEFERRED FOR EACH ROW`. Para `OLD.team_id`/`OLD.shift_date`: trava a linha de `cfg_teams` (`FOR UPDATE`), e recusa se a equipe é avaliável, não resta linha no calendário para equipe e data, e existe item em `orders_daily_schedules_items` ligado a um `orders_daily_schedules` com `schedule_date` igual.
- [ ] **Step 2:** `CREATE OR REPLACE` de `fn_orders_daily_schedule_save`, copiada de `20261110` (confirmar antes que é a última definição; comparar com o banco vivo se o MCP `supabase-ro` estiver disponível). Depois do `FOR UPDATE` do dia e antes do `DELETE`: travar em ordem de `id` as equipes dos pares `(order_id, team_id)` que não estão nos itens atuais do dia e recusar o primeiro par cuja equipe é avaliável, não tem turno em `p_date` e cujo departamento tem alguma marcação no mês. Manter os `REVOKE`/`GRANT`.
- [ ] **Step 3:** `_DOWN`: remove gatilho e função nova e restaura a `fn_orders_daily_schedule_save` de `20261110`.
- [ ] **Step 4:** `_TESTE`: roteiro em `BEGIN; ... ROLLBACK;` com blocos que mostram: remover o último turno com OS falha no `SET CONSTRAINTS ALL IMMEDIATE`; remover um de dois passa; apagar e reinserir o mesmo mês passa; salvar item já existente em equipe sem turno passa; item novo falha.
- [ ] **Step 5:** `diff` entre a função nova e a de `20261110` mostra só as declarações e o bloco de checagem. Commit `feat(db): equipe com OS programada não fica sem turno`.

---

### Task 2: Card recusa desligar o último turno

**Files:**
- Create: `services/orders/dailyScheduleShiftRule.ts`, `services/orders/dailyScheduleShiftRule.test.ts`
- Modify: `hooks/useDailyScheduleAvailability.ts` e seu teste, `views/Dashboards/OrdersDailyScheduleScreen.tsx`

**Interfaces:**
- Produces:
  - `removesLastShiftWithOrders(params: { teamId: string; shift: ShiftType; active: boolean; availability: AvailabilityByTeam; teams: Array<{ id: string; teamId: string }>; columns: Record<string, unknown[]> }): boolean`
  - `toggleShift(...)` passa a devolver `Promise<boolean>`: `true` se gravou; `false` em falha ou clique repetido.

- [ ] **Step 1:** Testes da regra: `true` ao desligar o único turno com OS na coluna; `false` ao ligar; `false` com os dois turnos ligados; `false` sem OS; `true` com a OS na segunda coluna do mesmo `teamId`; `false` sem disponibilidade carregada. No hook: `toggleShift` resolve `true` no sucesso e `false` quando o serviço rejeita.
- [ ] **Step 2:** `npx jest --config jest.config.cjs dailyScheduleShiftRule useDailyScheduleAvailability` → FAIL.
- [ ] **Step 3:** Implementar. Na tela, `onToggleShift` passa por um tratador que, quando a regra dá `true`, mostra `toast.error('Equipe com OS programada neste dia não pode ficar sem turno.')` e não grava.
- [ ] **Step 4:** mesmo comando → PASS. Commit `feat(programacao): bloqueia desligar o último turno de equipe com OS`.

---

### Task 3: Turno antes de programar ou autorizar

**Files:**
- Create: `hooks/useShiftThenRun.ts`, `hooks/useShiftThenRun.test.ts`
- Modify: `components/orderRequests/dailySchedule/ScheduleAuthorizeModal.tsx`, `ScheduleUnavailableModal.tsx` (texto), `ScheduleUnavailable.test.tsx`, `views/Dashboards/OrdersDailyScheduleScreen.tsx`

**Interfaces:**
- Consumes: `toggleShift(): Promise<boolean>` (Tarefa 2).
- Produces:
  - `useShiftThenRun(toggleShift, scopeKey: string): (teamId: string, shift: ShiftType, run: () => void) => Promise<void>` — chama `run` só se o turno gravou e `scopeKey` não mudou; ignora nova chamada enquanto houver uma em andamento; executa a versão de `run` da renderização mais recente (a tela passa uma função que lê `requestMove` por `ref`).
  - `ScheduleAuthorizeModal.onConfirm: (planId?: string, shift?: ShiftType) => void`.

- [ ] **Step 1:** Testes do hook: sucesso executa `run` uma vez; `false` não executa; `scopeKey` trocado durante a gravação não executa; duas chamadas seguidas gravam e executam uma vez. No modal: com `unavailable`, não há botão `Autorizar`, `TN` chama `onConfirm(undefined, 'TN')`; sem `unavailable`, `Autorizar` chama `onConfirm(undefined)`; com `isSaving`, TN e TE desabilitados.
- [ ] **Step 2:** `npx jest --config jest.config.cjs useShiftThenRun ScheduleUnavailable` → FAIL.
- [ ] **Step 3:** Implementar. `scopeKey = \`${contractId}:${date}\``. O aviso usa o hook com `requestMove(..., true)`. A autorização, quando vier `shift`, passa pelo hook antes de `authorizeOrderToScheduleTeam`; se o turno falhar, fecha a janela. Texto do aviso: `Escolha o turno: ele é lançado no calendário e só então a OS é programada.`
- [ ] **Step 4:** verificação completa → sem erros. Commit `feat(programacao): lança o turno antes de programar ou autorizar`.
- [ ] **Step 5:** Entregar ao usuário as migrations a aplicar, em ordem (`20261215`, `20261216`), e o roteiro manual.
