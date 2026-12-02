# Arquivamento em lote de visitas aprovadas — Plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans. Passos usam checkbox (`- [ ]`).

**Objetivo:** arquivar em lote, no dashboard de visitas, as visitas Aprovadas do contrato selecionado, gravando data de pagamento efetivado e documento de referência.

**Arquitetura:** `componente → dataService (proxy) → visitsService.fileOrderVisitsBatch → Supabase` (um único update guardado). Filtro Contrato do dashboard vira seleção única. O botão unitário "ARQUIVAR VISITA" é removido.

**Stack:** React 19 + TS, TanStack Query, Supabase, Jest (node `*.test.ts`, ui `*.test.tsx`).

**Spec:** [docs/superpowers/specs/2026-12-02-arquivamento-lote-visitas-design.md](../specs/2026-12-02-arquivamento-lote-visitas-design.md)

## Restrições globais
- Responder/comentar em pt-BR; imports relativos (alias `@/` só em testes).
- Proxy no `dataService` no formato `nome: (...args: Parameters<typeof svc.nome>): ReturnType<typeof svc.nome> => svc.nome(...args)` (sem `.bind`).
- Datas: `formatDateInBrazil`, nunca `toLocale*String`; timestamps com `getBrazilTimestamp()`.
- Migrations são aplicadas **manualmente pelo usuário**; conferir colunas reais com o MCP `supabase-ro`.
- Verificação antes de commit: `npx tsc --noEmit && npm test && npm run lint:eslint` (com `&&`, olhar a saída).
- Só o filtro **Contrato** do dashboard de visitas vira único; os demais filtros e as outras telas não mudam.
- Elegível ao arquivamento: `ovProcessingId === 5`, `!isFiled`, `ovAssetsAmount > 0` e `ovAssetsAmount === ovAssetsApprovedAmount`.
- Permissão do botão: `isAdminSuper` **ou** `manager` do contrato selecionado (`viewer` não).
- Commits terminam com `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Foco da revisão (casos que os testes das tarefas devem fixar)
1. Lote com visita já arquivada / não aprovada / de outro contrato → ignorada, não gravada, contada em `ignoredCount`.
2. Lista vazia de ids → não chama o banco, retorna `{ filedIds: [], ignoredCount: 0 }`.
3. Data futura ou vazia → modal bloqueia o envio.
4. Documento só com espaços → gravado como `null`; acima de 100 caracteres → bloqueado.
5. Usuário não-admin que é só `viewer` (ou sem contratos) → sem botão; sem contratos → aviso de estado vazio.

---

### Tarefa 1: Migration `ov_payment_doc`

**Arquivos:**
- Criar: `dev/supabase/migrations/20261219_add_ov_payment_doc_to_orders_visits.sql` e `..._DOWN.sql`
- Modificar: `dev/supabase/schema.sql` (coluna perto de `ov_payment_invoices`, ~linha 18125)

**Interfaces:** Produz coluna `orders_visits.ov_payment_doc text NULL`.

- [ ] **Passo 1:** pelo MCP `supabase-ro`, confirmar que `ov_payment_doc` não existe e que `ov_payment_at` é `timestamp without time zone`.
- [ ] **Passo 2:** `ALTER TABLE public.orders_visits ADD COLUMN IF NOT EXISTS ov_payment_doc text;` + `COMMENT ON COLUMN` (documento/processo em outro sistema de pagamento). DOWN faz `DROP COLUMN IF EXISTS`. Não recriar `v_orders_visits`.
- [ ] **Passo 3:** espelhar a coluna no `schema.sql`.
- [ ] **Passo 4:** commit `feat(db): coluna ov_payment_doc em orders_visits`. **Avisar o usuário para aplicar no SQL Editor antes das tarefas 2 e 6 irem a produção.**

### Tarefa 2: Serviço `fileOrderVisitsBatch`

**Arquivos:**
- Modificar: `services/orders/visitsService.ts` (perto de `fileOrderVisit`, ~4858), `services/dataService.ts` (proxy)
- Criar: `services/orders/visitsBatchFiling.ts` (helper puro) e `services/orders/visitsBatchFiling.test.ts`; `services/orders/fileOrderVisitsBatch.test.ts` (mock do supabase, seguir `services/units/unitDocumentsService.test.ts`)

**Interfaces:**
- Produz `isVisitEligibleForBatchFiling(v: { ovProcessingId?: number; isFiled?: boolean; ovAssetsAmount?: number; ovAssetsApprovedAmount?: number }): boolean`.
- Produz `normalizePaymentDoc(raw: string | undefined): string | null` (trim; vazio → `null`).
- Produz `fileOrderVisitsBatch(params: { visitIds: string[]; contractId: string; userId: string; paymentAt: string /* YYYY-MM-DD */; paymentDoc?: string }): Promise<{ filedIds: string[]; ignoredCount: number }>`.

- [ ] **Passo 1 (testes do helper):** elegível só com processamento 5, não arquivada, `ovAssetsAmount > 0` e igual a `ovAssetsApprovedAmount`; casos de recusa para cada condição. `normalizePaymentDoc('  ')` → `null`; `' P-123 '` → `'P-123'`. Rodar: `npx jest --config jest.config.cjs services/orders/visitsBatchFiling.test.ts` → FALHA.
- [ ] **Passo 2:** implementar o helper → PASSA.
- [ ] **Passo 3 (testes do serviço, supabase mockado):** (a) `visitIds: []` não chama o supabase; (b) lê `v_orders_visits` filtrando por `id in ids` e `o_contract_id = contractId`, reaplica a elegibilidade e atualiza **só** as elegíveis com `.in('id', eligible)` e `.not('ov_is_filed','is',true)`; payload exato `{ ov_is_filed: true, ov_approved_filed_user_id: userId, ov_approved_filed_at: <getBrazilTimestamp mockado>, ov_payment_at: paymentAt, ov_payment_doc: <normalizado> }`; (c) retorno `filedIds` = linhas devolvidas por `.select('id')` do update e `ignoredCount = visitIds.length - filedIds.length`; (d) erro do supabase propaga (lança).
- [ ] **Passo 4:** implementar `fileOrderVisitsBatch`; confirmar os nomes reais das colunas da view (`ov_processing_id`, `ov_assets_amount`, `ov_assets_approved_no_filed_amount`, `ov_assets_approved_filed_amount`) via `supabase-ro`. Adicionar o proxy no `dataService`. Não incluir em `offlineLayer.ts` (exige conexão).
- [ ] **Passo 5:** rodar os dois arquivos de teste → PASSAM; `npx tsc --noEmit`.
- [ ] **Passo 6:** commit `feat(visitas): serviço de arquivamento em lote com data e documento de pagamento`.

### Tarefa 3: Lista de contratos do dashboard (admin vê todos)

**Arquivos:**
- Modificar: `services/companies/companiesService.ts` (junto de `getManagedContracts`, ~829), `services/dataService.ts`
- Teste: `services/companies/contractsForVisitsDashboard.test.ts`

**Interfaces:** Produz `getContractsForVisitsDashboard(userId: string, isAdminSuper: boolean): Promise<Contract[]>` — admin → `getContracts()` (todos); demais → `getManagedContracts(userId)` (manager/viewer). Resultado ordenado alfabeticamente por `description`.

- [ ] **Passo 1:** teste: admin chama `getContracts` sem ids; não-admin chama `getManagedContracts`; ordenação alfabética. FALHA.
- [ ] **Passo 2:** implementar + proxy; PASSA. Conferir se existe escopo por cliente que deva se aplicar também ao admin (ver `useClientScope`); se existir, aplicar e registrar no commit.
- [ ] **Passo 3:** commit `feat(contratos): lista de contratos do dashboard de visitas (admin vê todos)`.

### Tarefa 4: Contrato único em `FilterBarResponsive`

**Arquivos:**
- Modificar: `components/ui/FilterBarResponsive.tsx` (prop opt-in `singleContract?: boolean`; usos de `contractId` nas linhas ~184, 197, 225, 249) e o componente `FilterSelectionContent` se ele não tiver modo de seleção única
- Teste: `components/ui/FilterBarResponsive.singleContract.test.tsx`

**Interfaces:** Produz `singleContract`: o modal do filtro Contrato aceita exatamente 1 opção; `advancedFilters.contractId` continua sendo `string[]` (com 1 id), para não mexer no restante do dashboard; sem botão "limpar" para contrato (obrigatório). Sem a prop, comportamento atual idêntico.

- [ ] **Passo 1:** teste ui: com `singleContract`, escolher um contrato resulta em `contractId: ['<id>']`; escolher outro substitui (não acumula); sem a prop, multi continua funcionando. FALHA.
- [ ] **Passo 2:** implementar (verificar como `FilterSelectionContent` trata `keepFullSelection`; adicionar modo único só se necessário). PASSA, e rodar os testes ui existentes que usam o componente.
- [ ] **Passo 3:** commit `feat(filtros): modo contrato único opt-in no FilterBarResponsive`.

### Tarefa 5: Dashboard com contrato único

**Arquivos:**
- Modificar: `views/Dashboards/OrdersVisitsDashboardAdmin.tsx` (carga de opções ~330-380; `onApply` ~961 e ~973; passar `singleContract`)

**Interfaces:** Consome T3 (`dataService.getContractsForVisitsDashboard(String(currentUser.id), !!currentUser.isAdminSuper)`) e T4 (`singleContract`). Produz: contrato padrão = o já aplicado se ainda existir na lista, senão o primeiro da lista; `contractId` sempre com 1 id; sem contratos → aviso "Você não tem contratos disponíveis para visualizar." e nenhuma consulta de visitas.

- [ ] **Passo 1:** trocar `getManagedContracts` pelo novo método; trocar o default "todos os contratos" pelo contrato único (nos dois `setAdvancedFilters`/`setAppliedFilters`).
- [ ] **Passo 2:** ajustar as validações "Selecione ao menos um contrato" para a nova regra e renderizar o estado vazio.
- [ ] **Passo 3:** se houver teste do dashboard, atualizá-lo; senão criar teste ui mínimo do estado vazio e do contrato padrão. `npx tsc --noEmit && npm test`.
- [ ] **Passo 4:** commit `feat(visitas): dashboard lista um contrato por vez`.

### Tarefa 6: Modal de arquivamento em lote

**Arquivos:**
- Criar: `components/ordersVisits/BatchFileVisitsModal.tsx` e `BatchFileVisitsModal.test.tsx` (seguir `DeleteVisitModal.test.tsx`: `UiVersionProvider`)

**Interfaces:**
- Produz `BatchFileVisitsModal({ isOpen, visits, ineligibleCount, onClose, onConfirm }: { isOpen: boolean; visits: { id: string; mask: string; unitDescription?: string; totalValue: number }[]; ineligibleCount: number; onClose: () => void; onConfirm: (p: { visitIds: string[]; paymentAt: string; paymentDoc?: string }) => Promise<void> })`.
- Conteúdo: lista com checkbox (todas marcadas), total em R$ das marcadas, campo data (padrão hoje no fuso de Brasília, obrigatório, `max` = hoje), campo documento (opcional, máx. 100), aviso "N visita(s) não elegível(is) ficaram de fora" quando `ineligibleCount > 0`.

- [ ] **Passo 1:** testes: confirmar desabilitado com data vazia ou futura; desmarcar visita atualiza o total e os ids enviados; documento só com espaços → `onConfirm` recebe `paymentDoc` vazio/undefined (normalização final é do serviço); mais de 100 caracteres bloqueia; sem nenhuma marcada, bloqueia; mostra o aviso de não elegíveis. FALHA.
- [ ] **Passo 2:** implementar; PASSA.
- [ ] **Passo 3:** commit `feat(visitas): modal de arquivamento em lote`.

### Tarefa 7: Botão no dashboard

**Arquivos:**
- Modificar: `views/Dashboards/OrdersVisitsDashboardAdmin.tsx` (card Aprovada, `stage.id === 5`, ~1045-1090)

**Interfaces:** Consome T2 (`dataService.fileOrderVisitsBatch`), T3/T5 (contrato único) e T6 (modal).

- [ ] **Passo 1:** calcular `canBatchFile = currentUser.isAdminSuper || await dataService.isUserContractManager(userId, contractId)` (estado reavaliado quando o contrato muda).
- [ ] **Passo 2:** botão "Arquivar" no card Aprovada, visível só com `canBatchFile` e ao menos 1 visita elegível; ao clicar, carrega as visitas Aprovadas do contrato (reutilizar a busca da lista já filtrada) e separa elegíveis (`isVisitEligibleForBatchFiling`) de `ineligibleCount`.
- [ ] **Passo 3:** `onConfirm` chama o serviço; sucesso → toast "N visita(s) arquivada(s)" (+ aviso se `ignoredCount > 0`) e `loadData(true)` / invalidar as queries do dashboard; erro → toast com a mensagem; sem rede → mensagem "Arquivar em lote exige conexão".
- [ ] **Passo 4:** teste ui do botão: invisível para viewer e visível para manager/admin (mockando `dataService`). `npx tsc --noEmit && npm test && npm run lint:eslint`.
- [ ] **Passo 5:** commit `feat(visitas): botão de arquivar aprovadas no dashboard`.

### Tarefa 8: Remover o arquivamento unitário

**Arquivos:**
- Modificar: `components/ordersVisits/OrderVisitCardDetail.tsx` (botão ~290-303; props `onFileVisit`, `isFileLoading` ~28, 35, 53, 60), `views/OrderVisit/OrderVisitScreen.tsx` (`handleFileVisit` ~520, `isFiling`, prop ~736 e ~761-767, diálogo ~1014), `components/ordersVisits/OrderVisitCardDetail.test.tsx`, `services/orders/visitsService.ts` (`fileOrderVisit`), `services/dataService.ts` (~336), `services/offline/offlineLayer.ts` (~168)

- [ ] **Passo 1:** `grep -rn "fileOrderVisit\b\|onFileVisit\|isFileLoading\|isFiling" --include=*.ts --include=*.tsx .` para listar todos os usos (incluir `OrderVisitCardDetailV2` e testes do offline).
- [ ] **Passo 2:** remover botão, props, handler, estado, diálogo, serviço, proxy e a entrada em `offlineLayer.ts`; limpar `isContractManagerAdminSuper` só se ficar sem uso (hoje também alimenta `isApprover`, ~844: provavelmente fica).
- [ ] **Passo 3:** atualizar `OrderVisitCardDetail.test.tsx` (tirar `onFileVisit`/`isFileLoading`; um teste novo garantindo que "ARQUIVAR VISITA" nunca aparece).
- [ ] **Passo 4:** `npx tsc --noEmit && npm test && npm run lint:eslint` → tudo verde.
- [ ] **Passo 5:** commit `refactor(visitas): remove arquivamento unitário do card de detalhe`.

### Tarefa 9: Verificação final
- [ ] `npx tsc --noEmit && npm test && npm run lint:eslint` com saída limpa.
- [ ] Com a migration aplicada pelo usuário, validar manualmente no `npm run dev`: admin vê todos os contratos; manager vê só os seus; viewer não vê o botão; arquivar 2 visitas com data e documento; conferir `ov_payment_at`, `ov_payment_doc`, `ov_is_filed` no banco (`supabase-ro`); card de detalhe sem botão de arquivar.
