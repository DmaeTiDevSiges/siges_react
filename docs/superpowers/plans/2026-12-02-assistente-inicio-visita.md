# Assistente de início de visita (equipe + transporte) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O líder só entra na execução da visita depois de confirmar equipe (passo 1) e transporte com km inicial (passo 2).

**Architecture:** "Iniciar visita" cria a visita como hoje e navega para uma nova tela `order-visit-setup` (assistente de 2 passos). A confirmação é gravada em 2 colunas novas de `orders_visits`, lidas por método próprio (sem mexer em views). Um guard no App leva o líder de visita não confirmada ao assistente. Equipe/veículos usam métodos que já passam pelo `dataService` e pela camada offline.

**Tech Stack:** React 19 + TS, TanStack Query, Supabase, Jest (node `*.test.ts`, ui `*.test.tsx`).

**Spec:** `docs/superpowers/specs/2026-12-02-assistente-inicio-visita-design.md`

## Global Constraints

- Textos e comentários em pt-BR; imports relativos (alias `@/` só nos testes).
- Método novo no `dataService`: serviço especializado + proxy `nome: (...args: Parameters<typeof svc.nome>): ReturnType<typeof svc.nome> => svc.nome(...args)` (sem `.bind`).
- Leitura em tela nova: `useQuery` (chave começa pelo recurso), sem `useEffect` + loading manual.
- Voltar do Android: `useBackToClose`/`registerBackHandler`, nunca `CapApp.addListener('backButton')`.
- Datas com `formatDateInBrazil`; SQL com `timezone('America/Sao_Paulo', now())`.
- Migration é aplicada manualmente pelo usuário; não recriar views; não alterar `flow_order_visit_create_v2/v3`.
- Componente em `components/ordersVisits/`, tela em `views/OrderVisit/`, serviço em `services/orders/`.
- Verificação final: `npx tsc --noEmit && npm test && npm run lint:eslint`.

## Review Focus

- Visita antiga (já em andamento antes da migration) não pode cair no assistente → migration preenche `ov_setup_confirmed_at` das existentes.
- Usuário que NÃO é o líder abre a visita → entra direto, sem assistente.
- Sem internet: confirmar grava na fila e libera a entrada; reenvio da fila não duplica nem erra.
- Líder tenta remover a si mesmo no passo 1 → bloqueado.
- Veículo escolhido sem km inicial (e sem "Não usei veículo") → não avança.
- Visita arquivada/encerrada/cancelada não exige confirmação.

---

### Task 1: Migration e serviço de confirmação

**Files:**
- Create: `dev/supabase/migrations/20261204_visit_setup_confirmation.sql`
- Modify: `services/orders/visitsService.ts` (seção TEAM MANAGEMENT, após `addTeamMember`)
- Modify: `services/dataService.ts` (proxies junto de `addTeamMember`, ~linha 1486)
- Test: `services/orders/visitsService.setupConfirmation.test.ts` (seguir o mock de supabase de `visitsService.markRevised.test.ts`)

**Interfaces:**
- Produces:
  - `visitsService.getVisitSetupConfirmation(visitId: string): Promise<{ confirmedAt: string | null; confirmedBy: string | null }>`
  - `visitsService.confirmVisitSetup(visitId: string, userId: string, options?: { offlineUuid?: string }): Promise<void>` — idempotente (reenvio não sobrescreve `confirmed_at` já gravado).
  - Proxies de mesmo nome em `dataService`.

- [ ] **Step 1: Migration.** `ALTER TABLE public.orders_visits ADD COLUMN IF NOT EXISTS ov_setup_confirmed_at timestamp, ADD COLUMN IF NOT EXISTS ov_setup_confirmed_by bigint REFERENCES public.users(id)`; em seguida `UPDATE ... SET ov_setup_confirmed_at = COALESCE(ov_started_at, timezone('America/Sao_Paulo', now())) WHERE ov_setup_confirmed_at IS NULL` (visitas existentes ficam confirmadas). Comentário no topo lembrando que é aplicada manualmente; sem DROP e sem views.
- [ ] **Step 2: Testes (falhando).** `getVisitSetupConfirmation` retorna `{confirmedAt:null, confirmedBy:null}` para linha sem confirmação e os valores (strings) quando há; `confirmVisitSetup('5','9')` faz `update` em `orders_visits` com `ov_setup_confirmed_by: 9` filtrando `id = 5` e `ov_setup_confirmed_at IS NULL` (idempotência); erro do supabase é relançado.
- [ ] **Step 3: Rodar e ver falhar:** `npx jest --config jest.config.cjs services/orders/visitsService.setupConfirmation.test.ts` → FAIL (métodos não existem).
- [ ] **Step 4: Implementar os dois métodos** em `visitsService` (consulta direta à tabela `orders_visits`, `confirmed_at` gravado com `toBrazilNaiveDateTime(new Date())`) e os proxies no `dataService`.
- [ ] **Step 5: Rodar o teste → PASS**, depois `npx tsc --noEmit`.
- [ ] **Step 6: Commit** `feat(visitas): serviço e migration de confirmação de equipe/transporte`.

### Task 2: Camada offline da confirmação

**Files:**
- Modify: `services/offline/offlineOps.ts` (registro de ops enfileiráveis, junto de `addTeamMember`/veículos em `offlineFlowOps.ts:590` como referência)
- Test: `services/offline/offlineOps.setupConfirmation.test.ts` (seguir padrão de `syncEngine.test.ts`)

**Interfaces:**
- Consumes: `visitsService.confirmVisitSetup` (Task 1).
- Produces: op offline `confirmVisitSetup` (`visitId: a => str(a[0])`, `entityKey` por visita) cujo `applyLocal` faz `patchCachedRead` de `getVisitSetupConfirmation` para `{confirmedAt: <agora>, confirmedBy: a[1]}`; `prepareArgs` injeta `{ offlineUuid }` se o serviço usar.

- [ ] **Step 1: Teste (falhando):** com a op aplicada offline, o cache de `getVisitSetupConfirmation` para a visita passa a ter `confirmedAt` preenchido; enfileirar duas vezes a mesma visita resulta em uma só entrada (mesma `entityKey`).
- [ ] **Step 2: Rodar → FAIL.**
- [ ] **Step 3: Implementar a op** seguindo o formato das ops vizinhas (`applyLocal`, `entityKey`); registrar `getVisitSetupConfirmation` como leitura cacheável e incluí-la no pré-download da visita (`prefetchVisitOffline`) para existir no cache quando a rede cair.
- [ ] **Step 4: Rodar → PASS** (`npx jest --config jest.config.cjs services/offline`).
- [ ] **Step 5: Commit** `feat(offline): confirmação de equipe/transporte na fila`.

### Task 3: Componente do assistente

**Files:**
- Create: `components/ordersVisits/VisitSetupWizard.tsx`
- Create: `components/ordersVisits/VisitSetupWizard.test.tsx`
- Modify: `views/OrderVisit/OrderVisitVehicle/OrderVisitVehiclesList.tsx` (somente se preciso expor o estado "veículos com km inicial" via callback opcional `onChange?: (state: { hasVehicles: boolean; allHaveInitialKm: boolean }) => void`)

**Interfaces:**
- Consumes: `dataService.getOrderVisitTeam(visitId)`, `addTeamMember`, `removeTeamMember`, `getOrderVisitVehicles`, `confirmVisitSetup`; `OrderVisitVehiclesList` props existentes (`visitId`, `isEditable`, `companyId`).
- Produces: `export const VisitSetupWizard: React.FC<{ visit: Pick<OrderVisit,'id'|'ovTeamLeadId'|'providerCompanyId'>; currentUserId: string; onConfirmed: () => void }>`.

- [ ] **Step 1: Testes UI (falhando)**, com `dataService` mockado:
  - mostra o passo 1 com os membros de `getOrderVisitTeam`; botão "Próximo" habilitado.
  - o líder não tem botão de remover; outro membro tem e chama `removeTeamMember(visitId, userId)`.
  - passo 2: "Confirmar e entrar" fica desabilitado com veículo sem km inicial; habilita ao informar o km, ou ao marcar "Não usei veículo".
  - ao confirmar chama `confirmVisitSetup(visitId, currentUserId)` e depois `onConfirmed`.
  - não há botão de fechar/cancelar; "Voltar" só retorna do passo 2 ao 1.
- [ ] **Step 2: Rodar `npx jest --config jest.config.cjs --selectProjects ui VisitSetupWizard` → FAIL.**
- [ ] **Step 3: Implementar** o componente: estado do passo (1|2) local; lista de equipe via `useQuery(['visit-team', visitId])` com invalidação após add/remove; adicionar membro reutilizando o seletor de usuários que `OrderVisitCardDetail` usa para `onAddTeamMember` (conferir lá e extrair para componente compartilhado só se for preciso; a checagem `getOpenVisitConflicts` já é feita em `addTeamMember`); passo 2 renderiza `OrderVisitVehiclesList` + checkbox "Não usei veículo" (desabilita a lista quando marcado). `useBackToClose` bloqueia o voltar do Android durante o assistente. Botão de PDF não se aplica.
- [ ] **Step 4: Rodar → PASS**; `npx tsc --noEmit`.
- [ ] **Step 5: Commit** `feat(visitas): assistente de 2 passos para confirmar equipe e transporte`.

### Task 4: Tela, navegação e guard obrigatório

**Files:**
- Create: `views/OrderVisit/OrderVisitSetupScreen.tsx` (casca: carrega a visita, renderiza `VisitSetupWizard`, `onConfirmed` → `onDone()`)
- Modify: `App.tsx` (union `Screen` linha ~117; `onStartVisit` ~2885-2905; `canEnterScreen` ~3359; navegação para `order-visit-execute` nas linhas ~258, ~1036, ~1261)
- Modify: `app/routes.tsx` (rota lazy `order-visit-setup`) e `app/screenRoutes.ts` (`{ screen: 'order-visit-setup', pattern: '/visit/:visitId/setup', hidden: '/visit', params: ['visitId'] }`)
- Create: `hooks/useVisitSetupGuard.ts`
- Test: `hooks/useVisitSetupGuard.test.tsx`, `app/screenRoutes.test.tsx` (casos novos)

**Interfaces:**
- Consumes: `dataService.getVisitSetupConfirmation`, `VisitSetupWizard`.
- Produces: `useVisitSetupGuard(visit: {id:string; ovTeamLeadId?: string; ovStatusId?: number; isFiled?: boolean} | null, currentUserId?: string): { needsSetup: boolean; loading: boolean }` — `needsSetup` só é `true` quando: usuário é o líder (`ovTeamLeadId === currentUserId`), status 1, não arquivada e `confirmedAt === null`.

- [ ] **Step 1: Testes (falhando):** guard retorna `needsSetup=false` para não-líder, para visita encerrada/arquivada e para `confirmedAt` preenchido; `true` para líder + status 1 + sem confirmação; enquanto carrega `loading=true` e `needsSetup=false`. Rotas: `toPath('order-visit-setup', {visitId:'12'})` = `/visit/12/setup` e `fromPath('/visit/12/setup')` devolve a tela e a seleção.
- [ ] **Step 2: Rodar → FAIL.**
- [ ] **Step 3: Implementar** o guard (`useQuery(['visit-setup', visitId])`), a tela e as rotas. Em `App.tsx`: ao iniciar, em vez de `setCurrentScreen('order-visit-execute')` ir para `order-visit-setup` (usando `updatedUser.ovIdInProgress`); nos demais pontos que abrem a execução do líder, redirecionar para `order-visit-setup` quando `needsSetup`; `canEnterScreen('order-visit-setup')` exige visita selecionada/em andamento. Após `onDone`, invalidar `['visit-setup', visitId]` e ir para `order-visit-execute`.
- [ ] **Step 4: Rodar → PASS**; teste manual com `npm run dev`: iniciar visita → assistente → não dá para pular (voltar, URL `/visit/<id>` direto, recarregar) → confirmar → entra; visita antiga abre direto.
- [ ] **Step 5: Verificação completa:** `npx tsc --noEmit && npm test && npm run lint:eslint` sem erros.
- [ ] **Step 6: Commit** `feat(visitas): confirmação obrigatória de equipe e transporte ao iniciar visita`.

### Task 5: Aplicação da migration

- [ ] **Step 1:** Avisar o usuário para aplicar `20261204_visit_setup_confirmation.sql` no SQL Editor antes de usar a tela; conferir com o MCP `supabase-ro` que as colunas existem e que as visitas antigas têm `ov_setup_confirmed_at` preenchido.
- [ ] **Step 2:** Atualizar `dev/supabase/schema.sql` com as 2 colunas, se o arquivo for mantido em dia para `orders_visits`.
