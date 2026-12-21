# Estorno pelo card da visita — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** botão de estorno da aprovação financeira nos cards de Gestão → Visitas e tooltip com o motivo no "TOTAL REJEITADO".

**Architecture:** o modal de estorno da aba Financeiro vira componente compartilhado; um botão próprio (botão + modal) entra no card só quando a tela diz que o usuário pode estornar; a tela busca uma vez os contratos em que o usuário é gestor. O rodapé de custos ganha o tooltip do motivo.

**Tech Stack:** React 19 + TypeScript, TanStack Query, Jest + Testing Library.

**Spec:** [docs/superpowers/specs/2026-12-21-estorno-no-card-design.md](../specs/2026-12-21-estorno-no-card-design.md)

## Global Constraints

- Quem vê o botão: `currentUser.isAdminSuper` ou gestor (`role = 'manager'`, não excluído) do contrato da visita (`visit.contractId`).
- Quando aparece: `visit.ovCostsStatus === 'approved'` e `!visit.isFiled`; sem internet, desabilitado com `title` "Estorno só com internet.".
- Só em `views/Dashboards/OrdersVisitsDashboardAdmin.tsx`; as outras telas do card não passam as props novas e não mudam.
- Botão vermelho; o clique não abre a visita (`stopPropagation`).
- Textos: botão/`aria-label` `Estornar aprovação`; tooltip `Motivo: <motivo>`.
- Verificação antes de cada commit: `npx tsc --noEmit && npm test && npm run lint:eslint`.

## Review Focus

1. **Clique no botão ou dentro do modal abre a visita** (o card inteiro tem `onClick`): o botão e o modal param a propagação. Teste na Task 2.
2. **Viewer do contrato vê o botão:** a lista de contratos da tela inclui viewers; a lista do botão é só `manager`. Teste na Task 1.
3. **Card com custos rejeitados sem motivo** (rejeições antigas): sem ícone e sem tooltip vazio. Teste na Task 2.
4. **Depois do estorno o card continua "APROVADO"**: a tela recarrega a lista sem skeleton (`loadData(false)`); a camada offline já marca as cópias como velhas (PR #57).
5. **Usuário sem contrato de gestor e não admin:** nenhum botão, sem erro. Coberto pela Task 1 (lista vazia).

---

### Task 1: Contratos em que o usuário é gestor

**Files:**
- Modify: `services/companies/companiesService.ts` (junto de `isUserContractManager`), `services/dataService.ts`
- Test: `services/companies/companiesService.managerContracts.test.ts`

**Interfaces:**
- Produces: `companiesService.getManagerContractIds(userId: string): Promise<string[]>` — `contracts_managers` com `manager_id = userId`, `role = 'manager'`, `is_deleted = false`; devolve os `contract_id` como string; erro → `[]` (como `isUserContractManager`). Proxy no `dataService`.

- [ ] **Step 1:** teste com mock de `../core/supabase`: filtra por `manager_id`, `role = 'manager'` e `is_deleted = false`; `[{ contract_id: 7 }, { contract_id: 9 }]` → `['7', '9']`; erro → `[]`.
- [ ] **Step 2:** `npx jest --config jest.config.cjs services/companies/companiesService.managerContracts.test.ts` → FAIL (`is not a function`).
- [ ] **Step 3:** implementar método e proxy.
- [ ] **Step 4:** mesmo comando → PASS; `npx tsc --noEmit` limpo.
- [ ] **Step 5:** commit `feat(contratos): ids dos contratos em que o usuário é gestor`.

### Task 2: Modal compartilhado, botão do card e tooltip do motivo

**Files:**
- Create: `components/ordersVisits/RevertFinancialApprovalModal.tsx`, `components/ordersVisits/RevertFinancialApprovalButton.tsx`
- Modify: `views/OrderVisit/OrderVisitFinancialDetail.tsx` (usa o modal novo), `components/dashboards/ordersVisitsAdmin/DashboardOrdersVisitsAdminListItem.tsx`, `components/ordersVisits/VisitCostsFooter.tsx`, `components/dashboards/ordersVisitsAdmin/mapVisitRow.ts`
- Test: `components/ordersVisits/RevertFinancialApprovalButton.test.tsx`, `components/ordersVisits/VisitCostsFooter.test.tsx`, `components/dashboards/ordersVisitsAdmin/DashboardOrdersVisitsAdminListItem.test.tsx`

**Interfaces:**
- Consumes: `dataService.revertVisitFinancialApproval(visitId, reason)`.
- Produces:
  - `RevertFinancialApprovalModal({ visitId: string; isOpen: boolean; onClose: () => void; onReverted: () => void })` — o modal que hoje está em `OrderVisitFinancialDetail` (título, aviso, `Textarea` "Motivo do estorno", "Cancelar"/"Confirmar estorno", `alert(error.message)` no erro), agora com estado e chamada próprios; o conteúdo do modal para a propagação do clique.
  - `RevertFinancialApprovalButton({ visitId: string; onReverted: () => void })` — botão-ícone vermelho (`aria-label` e `title` "Estornar aprovação"; offline: desabilitado com `title` "Estorno só com internet.", via `useNetworkStatus`) que abre o modal; clique com `stopPropagation`.
  - `DashboardOrdersVisitsAdminListItem` ganha `canRevertFinancial?: boolean` e `onFinancialReverted?: () => void`; renderiza o botão ao lado do PDF quando `canRevertFinancial && visit.ovCostsStatus === 'approved' && !visit.isFiled`.
  - `VisitCostsFooter` ganha `rejectionReason?: string | null`; com `processingId === 5`, `costsStatus === 'rejected'` e motivo não vazio, a caixa do total recebe `title="Motivo: <motivo>"` e um ícone `info`.
  - `mapVisitRow` passa a preencher `ovCostsRejectionReason: row.ov_costs_rejection_reason ?? null`; o card passa `rejectionReason={visit.ovCostsRejectionReason}` ao rodapé.

- [ ] **Step 1: testes que falham.**
  - Botão: clicar não chama o `onClick` de um `div` pai; abre o modal; motivo `'   '` deixa "Confirmar estorno" desabilitado; motivo `'valor errado'` chama `revertVisitFinancialApproval('9', 'valor errado')` e `onReverted`; offline → desabilitado com `title` "Estorno só com internet.".
  - Card: com `canRevertFinancial` e `ovCostsStatus: 'approved'` → botão "Estornar aprovação" presente; sem `canRevertFinancial`, com `ovCostsStatus: 'rejected'` ou com `isFiled: true` → ausente (mock do botão como nos outros mocks do teste).
  - Rodapé: `processingId: 5`, `costsStatus: 'rejected'`, `rejectionReason: 'valor errado'` → elemento com `title` "Motivo: valor errado"; sem motivo → nenhum `title` começando com "Motivo:".
  - Os testes existentes de `OrderVisitFinancialDetail` continuam passando sem mudança.
- [ ] **Step 2:** rodar os três arquivos de teste → FAIL pelos motivos esperados (componente ausente, botão ausente, `title` ausente).
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** `npx jest --config jest.config.cjs components/ordersVisits components/dashboards/ordersVisitsAdmin views/OrderVisit/OrderVisitFinancialDetail.test.tsx` → PASS.
- [ ] **Step 5:** commit `feat(visitas): estorno pelo card e motivo da rejeição no total`.

### Task 3: Ligar na tela Gestão → Visitas

**Files:**
- Modify: `views/Dashboards/OrdersVisitsDashboardAdmin.tsx`

**Interfaces:**
- Consumes: `dataService.getManagerContractIds` (Task 1); props do card (Task 2).

- [ ] **Step 1:** `useQuery({ queryKey: ['contracts_managers', 'manager-contract-ids', currentUser.id], queryFn: () => dataService.getManagerContractIds(String(currentUser.id)), enabled: !currentUser.isAdminSuper })`; `canRevertFinancial = !!currentUser.isAdminSuper || ids.includes(String(visit.contractId))`; `onFinancialReverted={() => loadData(false)}` (recarga silenciosa, como o tempo real).
- [ ] **Step 2:** verificação completa `npx tsc --noEmit && npm test && npm run lint:eslint` → tudo passa, ESLint sem erros.
- [ ] **Step 3:** commit `feat(visitas): botão de estorno nos cards de Gestão → Visitas`.
