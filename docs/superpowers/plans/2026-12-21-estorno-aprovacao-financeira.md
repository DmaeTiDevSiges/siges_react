# Estorno da aprovação financeira — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** permitir que o gestor do contrato ou o admin super estorne a aprovação financeira de uma visita, devolvendo os custos para "rejeitados" com motivo.

**Architecture:** uma função `SECURITY DEFINER` no banco (`fc_visit_costs_revert`) confere e grava o estorno numa transação; o `visitsService` a chama por `supabase.rpc`, com proxy no `dataService`; a tela `OrderVisitFinancialDetail` ganha o botão, o modal com motivo e o aviso de estorno.

**Tech Stack:** PostgreSQL/Supabase self-hosted (migration manual), React 19 + TypeScript, TanStack Query, Jest + Testing Library.

**Spec:** [docs/superpowers/specs/2026-12-21-estorno-aprovacao-financeira-design.md](../specs/2026-12-21-estorno-aprovacao-financeira-design.md)

## Global Constraints

- Quem estorna: gestor do contrato da visita (`contracts_managers.role = 'manager'`, não excluído) ou `users.is_admin_super`. O `viewer` não estorna.
- Estorno recusado: custos ≠ `approved`; visita arquivada (`ov_is_filed`), cancelada (`is_canceled`) ou excluída (`is_deleted`); serviço não excluído da visita com linha em `orders_visits_services_invoices`; motivo vazio após `btrim`.
- Destino: `ov_costs_status = 'rejected'`, com `ov_costs_rejected_at/_user_id/_rejection_reason` = momento, usuário e motivo do estorno; `ov_costs_reverted_at/_user_id/_reason` com os mesmos valores; carimbo de aprovação e snapshot limpos (`ov_costs_approved_at`, `ov_costs_approved_user_id`, `ov_costs_approved_total/services/materials/vehicles` = NULL, `ov_costs_vehicle_pending` = false, `ov_costs_vehicle_estimated` = NULL).
- `ov_costs_reverted_*` não são limpos no reenvio nem na nova aprovação.
- Horário no SQL: `timezone('America/Sao_Paulo', now())`. Datas na tela: `formatDateInBrazil`.
- Migration aplicada **manualmente pelo usuário** no SQL Editor; sem `DROP ... CASCADE`; view por `CREATE OR REPLACE` com colunas novas **ao final**. Depois de aplicar: reiniciar o serviço `rest` no Easypanel (o `NOTIFY pgrst` não basta).
- Código em inglês (nomes, ids); textos da tela e mensagens em português.
- `dataService`: proxy no formato `nome: (...args: Parameters<typeof svc.nome>): ReturnType<typeof svc.nome> => svc.nome(...args)`.
- Leitura nova na tela via `useQuery` (chave começando pelo recurso).
- Verificação antes de cada commit: `npx tsc --noEmit && npm test && npm run lint:eslint`.

Mensagens fixas da função (o app as mostra como vierem):

| Caso | Mensagem |
|---|---|
| visita inexistente | `Visita não encontrada.` |
| motivo vazio | `Informe o motivo do estorno.` |
| custos ≠ approved | `Só é possível estornar custos aprovados.` |
| arquivada/cancelada/excluída | `Visita arquivada, cancelada ou excluída não aceita estorno.` |
| sem permissão | `Só o gestor do contrato ou o administrador pode estornar a aprovação.` |
| nota vinculada | `Há nota fiscal vinculada a serviço desta visita. Desvincule a nota antes de estornar.` |

## Review Focus

1. **Rejeição comum depois de um estorno** (estorno → reenvio → gestor rejeita normalmente): a tela deve mostrar "Rejeitado por", não o aviso de estorno. Regra: é estorno só quando `ovCostsRevertedAt === ovCostsRejectedAt` (a função grava o mesmo instante nos dois). Teste na Task 3.
2. **Dois estornos ao mesmo tempo / duplo clique:** o segundo recebe `Só é possível estornar custos aprovados.` (a função trava a visita com `FOR UPDATE` antes de conferir). Cenário no `_TESTE.sql` (Task 1); na tela, o botão de confirmar fica desabilitado durante o envio (Task 3).
3. **Motivo só com espaços:** recusado na tela (botão desabilitado) e na função. Teste na Task 3 e cenário na Task 1.
4. **Nota vinculada a serviço excluído:** não bloqueia (só serviços com `is_deleted` falso contam), igual a `fc_visit_service_open`. Cenário na Task 1.
5. **Viewer do contrato ou gestor de outro contrato:** recusado pela função mesmo chamando o banco direto. Cenário na Task 1.

---

### Task 1: Migration — colunas, função de estorno, view, DOWN e teste SQL

**Files:**
- Create: `dev/supabase/migrations/20261266_revert_financial_approval.sql`
- Create: `dev/supabase/migrations/20261266_revert_financial_approval_DOWN.sql`
- Create: `dev/supabase/migrations/20261266_revert_financial_approval_TESTE.sql`

**Interfaces:**
- Produces: colunas `orders_visits.ov_costs_reverted_at timestamp`, `ov_costs_reverted_user_id bigint REFERENCES users(id)`, `ov_costs_reverted_reason text`; função `public.fc_visit_costs_revert(p_ov_id bigint, p_reason text) RETURNS void`, `SECURITY DEFINER`, `SET search_path TO 'public'`, `GRANT EXECUTE ... TO authenticated`; `v_orders_visits` com as três colunas novas ao final, mesmos nomes.

- [ ] **Step 1: Pegar a definição viva da view.** O `schema.sql` pode estar defasado. Pelo MCP `supabase-ro` (ver `docs/SUPABASE_MCP_LEITURA.md`), rode `SELECT pg_get_viewdef('public.v_orders_visits'::regclass, true);` e use o resultado como base do `CREATE OR REPLACE VIEW`. Sem o MCP, peça ao usuário para rodar a consulta e colar o resultado. Confira também, pela mesma via, os nomes reais das colunas `ov_costs_*`, `updated_at`/`updated_user_id` em `orders_visits` e `role`/`is_deleted` em `contracts_managers`.

- [ ] **Step 2: Escrever o `_TESTE.sql`**, no padrão de `20261256_services_invoices_TESTE.sql` (`BEGIN` … `ROLLBACK`, helpers `pg_temp.recusa`, `pg_temp.confere`, `pg_temp.entra`, aviso final `TESTE OK`). Monta uma visita aprovada (prepara via UPDATE dentro da transação) num contrato com um gestor `manager`, um `viewer` e um usuário de fora, e verifica:
  - viewer, usuário de fora e gestor de outro contrato → `Só o gestor do contrato ou o administrador pode estornar a aprovação.`
  - motivo `'   '` → `Informe o motivo do estorno.`
  - visita com `ov_is_filed = true` → `Visita arquivada, cancelada ou excluída não aceita estorno.`
  - serviço da visita com nota vinculada → `Há nota fiscal vinculada…`; com o mesmo serviço marcado `is_deleted = true` → estorno passa.
  - gestor estorna: `ov_costs_status = 'rejected'`, `ov_costs_rejection_reason = motivo`, `ov_costs_rejected_at = ov_costs_reverted_at`, `ov_costs_rejected_user_id = ov_costs_reverted_user_id = gestor`, `ov_costs_approved_at` e `ov_costs_approved_total` NULL, `ov_costs_vehicle_pending = false`.
  - segundo estorno na mesma visita → `Só é possível estornar custos aprovados.`
  - admin super estorna outra visita aprovada sem ser gestor → passa.
  - a view `v_orders_visits` devolve `ov_costs_reverted_reason` da visita estornada.

- [ ] **Step 3: Escrever a migration.** `ADD COLUMN IF NOT EXISTS` das três colunas com `COMMENT`; função que: busca o usuário por `users.uuid = auth.uid()`; trava `orders_visits` da visita com `FOR UPDATE`; confere, nesta ordem, visita existe, motivo, status, arquivada/cancelada/excluída, permissão (admin super, ou `contracts_managers` com `contract_id` = `orders.contract_id` da OS da visita, `manager_id` = usuário, `lower(role) = 'manager'`, não excluído), nota vinculada (`orders_visits_services` não excluído com `ov_id` = visita `JOIN orders_visits_services_invoices`); grava os campos da Global Constraints com um único `v_now := timezone('America/Sao_Paulo', now())` e o motivo com `btrim`, mais `updated_at`/`updated_user_id` como faz `approveVisitFinancial`. Arquivo idempotente, com cabeçalho no padrão de `20261025_add_financial_approval_snapshot.sql`.

- [ ] **Step 4: Escrever o `_DOWN`.** Recria a view sem as colunas novas (definição do Step 1). Como a view perde colunas, o `CREATE OR REPLACE` não serve: liste antes as views dependentes (`v_orders_visits_assets` e outras, via `pg_depend`/MCP) e recrie todas no mesmo arquivo. Depois, `DROP FUNCTION` e `DROP COLUMN` das três colunas.

- [ ] **Step 5: Aplicação pelo usuário.** Peça ao usuário, um passo de cada vez: (a) rodar a migration no SQL Editor; (b) reiniciar o `rest` no Easypanel; (c) rodar o `_TESTE.sql`. Esperado: o aviso `TESTE OK`. Se falhar, corrija e repita.

- [ ] **Step 6: Commit**

```bash
git add dev/supabase/migrations/20261266_revert_financial_approval*.sql
git commit -m "feat(db): função de estorno da aprovação financeira de visitas"
```

### Task 2: Serviço, fachada e tipo da visita

**Files:**
- Modify: `services/orders/visitsService.ts` (seção FINANCIAL APPROVAL, ~linha 5195; mapeamento da visita, ~linha 808)
- Modify: `services/dataService.ts` (junto de `resetVisitCostsStatus`, ~linha 357)
- Modify: `types/index.ts` (campos `ovCosts*`, ~linha 1298)
- Test: `services/orders/visitsService.revertFinancial.test.ts`

**Interfaces:**
- Consumes: `fc_visit_costs_revert(p_ov_id, p_reason)` (Task 1).
- Produces:
  - `visitsService.revertVisitFinancialApproval(visitId: string, reason: string): Promise<void>` — `supabase.rpc('fc_visit_costs_revert', { p_ov_id: Number(visitId), p_reason: reason })`; lança `new Error(error.message)` para a tela mostrar a mensagem da função.
  - `visitsService.hasVisitServiceInvoiceLinked(visitId: string): Promise<boolean>` — true se algum `orders_visits_services` não excluído da visita tem linha em `orders_visits_services_invoices`.
  - os dois com proxy no `dataService`.
  - `OrderVisit.ovCostsRevertedAt?: string | null`, `ovCostsRevertedUserId?: string | null`, `ovCostsRevertedReason?: string | null`, preenchidos no mapeamento a partir de `ov_costs_reverted_*` (`|| null`, id com `?.toString()`).

- [ ] **Step 1: Escrever os testes que falham** (mock de `../core/supabase` como em `visitsServiceDeleteVisit.test.ts`):
  - `revertVisitFinancialApproval('42', 'valor errado')` chama `rpc` com `('fc_visit_costs_revert', { p_ov_id: 42, p_reason: 'valor errado' })` e resolve.
  - com `rpc` devolvendo `{ error: { message: 'Há nota fiscal vinculada a serviço desta visita. Desvincule a nota antes de estornar.' } }`, rejeita com essa mesma mensagem.
  - `hasVisitServiceInvoiceLinked('42')` → true quando a consulta devolve uma linha, false quando devolve `[]`.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx jest --config jest.config.cjs services/orders/visitsService.revertFinancial.test.ts`
Expected: FAIL (`revertVisitFinancialApproval is not a function`).

- [ ] **Step 3: Implementar** os dois métodos, os proxies e os campos do tipo e do mapeamento.

- [ ] **Step 4: Rodar e ver passar**

Run: `npx jest --config jest.config.cjs services/orders/visitsService.revertFinancial.test.ts && npx tsc --noEmit`
Expected: PASS, tsc sem erros.

- [ ] **Step 5: Commit**

```bash
git add services/orders/visitsService.ts services/orders/visitsService.revertFinancial.test.ts services/dataService.ts types/index.ts
git commit -m "feat(visitas): serviço de estorno da aprovação financeira"
```

### Task 3: Tela — botão, modal e aviso de estorno

**Files:**
- Modify: `views/OrderVisit/OrderVisitFinancialDetail.tsx`
- Test: `views/OrderVisit/OrderVisitFinancialDetail.test.tsx`

**Interfaces:**
- Consumes: `dataService.revertVisitFinancialApproval`, `dataService.hasVisitServiceInvoiceLinked`, `OrderVisit.ovCostsReverted*` (Task 2); `useNetworkStatus` (`hooks/useNetworkStatus.ts`); `Button` (`components/ui/Button`, `variant="danger"`).

Regras da tela:
- Botão `Estornar aprovação` (`Button variant="danger"`) no bloco "Aprovado por…", quando `isFinancialApprovalEnabled()`, `costsStatus === 'approved'`, `isApprover` e `!visit.isFiled`.
- Nota vinculada: `useQuery({ queryKey: ['orders_visits_service_invoices_linked', visit.id], queryFn: () => dataService.hasVisitServiceInvoiceLinked(visit.id), enabled: <condições do botão> })`. Com `true`, o botão fica desabilitado e aparece abaixo: `Há nota fiscal vinculada a serviço desta visita: desvincule a nota para estornar.`
- Sem conexão (`!isConnected`): botão desabilitado com `Estorno só com internet.`
- Modal no padrão do modal de rejeição: título `Estornar aprovação financeira`, aviso `Os custos voltam como rejeitados e a contratada poderá corrigir e reenviar.`, `Textarea` com label `Motivo do estorno`, botões `Cancelar` e `Confirmar estorno` (desabilitado com motivo vazio após `trim` ou durante o envio; texto `Estornando...` durante o envio).
- Sucesso: fecha o modal, limpa o motivo, chama `onVisitUpdated`. Erro: `alert(error.message)` (mensagem da função), como os outros passos da tela.
- Aviso: no bloco de rejeitado, quando `visit.ovCostsRevertedAt` existe e é igual a `visit.ovCostsRejectedAt`, o rótulo vira `Motivo do estorno:` e a linha vira `Aprovação estornada por {ovCostsRejectedUserNameShort} em {data} {hora}h` (mesmo `formatDateInBrazil` da linha "Rejeitado por").

- [ ] **Step 1: Escrever os testes que falham.** Envolver o render num `QueryClientProvider` (novo `QueryClient` com `retry: false` por teste); mock de `useNetworkStatus` controlável; `dataService` mockado com `revertVisitFinancialApproval` e `hasVisitServiceInvoiceLinked`. Base: `{ id: '1', ovProcessingId: 5, ovCostsStatus: 'approved', ovCostsApprovedAt: '2026-12-20 10:00:00' }`.
  - aprovador, sem nota, online → botão `Estornar aprovação` habilitado; não aprovador → botão ausente; `isFiled: true` → ausente.
  - `hasVisitServiceInvoiceLinked` resolve `true` → botão desabilitado e texto `Há nota fiscal vinculada a serviço desta visita` visível.
  - offline → botão desabilitado e `Estorno só com internet.` visível.
  - modal: motivo `'   '` → `Confirmar estorno` desabilitado; motivo `'valor errado'` → clicar chama `revertVisitFinancialApproval('1', 'valor errado')` e `onVisitUpdated`.
  - erro com mensagem `Só é possível estornar custos aprovados.` → `alert` chamado com ela.
  - `ovCostsStatus: 'rejected'`, `ovCostsRejectedAt` = `ovCostsRevertedAt` = `'2026-12-21 09:00:00'`, `ovCostsRejectedUserNameShort: 'Ana'` → mostra `Aprovação estornada por` e `Motivo do estorno:`.
  - mesmo caso com `ovCostsRevertedAt: '2026-12-20 08:00:00'` (rejeição comum depois de um estorno) → mostra `Rejeitado por` e não mostra `Aprovação estornada por`.
  - o teste existente (botão de envio por permissão) continua passando com o novo wrapper.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx jest --config jest.config.cjs views/OrderVisit/OrderVisitFinancialDetail.test.tsx`
Expected: FAIL (botão `Estornar aprovação` não encontrado).

- [ ] **Step 3: Implementar** as regras acima no componente.

- [ ] **Step 4: Rodar a verificação completa**

Run: `npx tsc --noEmit && npm test && npm run lint:eslint`
Expected: tudo passa; ESLint sem erros.

- [ ] **Step 5: Commit**

```bash
git add views/OrderVisit/OrderVisitFinancialDetail.tsx views/OrderVisit/OrderVisitFinancialDetail.test.tsx
git commit -m "feat(visitas): botão de estorno da aprovação financeira"
```

### Task 4: Conferência no app

- [ ] **Step 1:** Com a migration aplicada, rode `npm run dev` e, como gestor de contrato, estorne uma visita aprovada de teste: ela vai para "Custos Rejeitados" com o aviso de estorno, a edição de serviços/materiais/veículos destrava e o botão "Reenviar para Análise" aparece. No painel de visitas, ela entra no card "Custos rejeitados" e sai do valor do card "Aprovada".
- [ ] **Step 2:** Numa visita aprovada com nota vinculada, o botão aparece desabilitado com a explicação.
- [ ] **Step 3:** Atualize `docs/manual/04-visitas-tecnicas.md` com um parágrafo sobre o estorno (quem pode, quando é bloqueado, para onde a visita volta) e faça o commit.
