# Controle de estoque por nota fiscal — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Corrigir a conclusão de compra atual e criar a compra direta por nota fiscal, com baixa PEPS pelo uso nos ativos das visitas e cobrança ao preço da nota.

**Architecture:** A regra vive no Postgres (tabelas de nota, lote e apropriação; gatilhos em `orders_visits_assets_materials`; RPCs atômicas). O app só registra notas por RPC e mostra saldo, origem e pendências.

**Tech Stack:** Supabase/PostgreSQL (PL/pgSQL), React 19 + TypeScript, TanStack Query, Jest.

**Spec:** `docs/superpowers/specs/2026-12-04-controle-estoque-nf-design.md`

## Global Constraints

- Ler `AGENTS.md` e `docs/agents/` antes de começar. Textos e comentários em pt-BR.
- Migrations são aplicadas **manualmente pelo usuário**; cada uma tem `_DOWN.sql` e `_TESTE.sql` (padrão de `20261223_add_units_assets_tags_location_TESTE.sql`: `BEGIN; DO $$…$$; ROLLBACK;`, sucesso = `TESTE OK`). Não há Postgres local: o passo "rodar o teste" é pedido ao usuário, e a tarefa só fecha com a confirmação.
- Antes de escrever SQL, conferir colunas, views e gatilhos no banco vivo (MCP `supabase-ro`; sem ele, pedir ao usuário). Antes de `DROP VIEW`, listar dependentes e recriar no mesmo arquivo, com `security_invoker='true'` e os GRANTs.
- Funções: `SET search_path TO 'public'`; terminar migrations com `NOTIFY pgrst, 'reload schema'`.
- Datas: `timezone('America/Sao_Paulo', now())`; na tela, `formatDateInBrazil`.
- `dataService.ts` só ganha proxy `(...args: Parameters<…>): ReturnType<…>`. Leitura em tela nova usa `useQuery`. Imports relativos.
- Nenhum passo novo para o técnico; lançamento nunca é bloqueado por falta de saldo ou internet.
- `cfg_companies.purchase_flow`: `'approval'` (empresa 1) ou `'direct'` (padrão). Notas, lotes, baixa e bloqueio de saldo só valem para material cujo `provider_company_id` é `'direct'`. Nenhum código compara `company_id = 1`, exceto a carga inicial da coluna.
- Empresa `'approval'`: fluxo e comportamento de hoje, salvo as correções da Tarefa 1.
- Visita com `ov_is_filed` ou `ov_costs_status = 'approved'`: `value_unit` nunca muda pela baixa.
- Verificação antes de cada commit: `npx tsc --noEmit && npm test && npm run lint:eslint`. Trabalhar na branch `feat/estoque-nf`.

## Review Focus

1. Quantidade editada várias vezes (3 → 5 → 1 → 3): saldo e apropriações voltam ao mesmo estado, sem sobra (teste na Tarefa 3).
2. Editar só quantidade, A/D ou observação não pode marcar "preço manual" (Tarefas 3 e 6).
3. "Copiar relatório" para um ativo que já tem materiais: devolve o antigo e consome o novo, preservando preço manual (Tarefa 6).
4. Reenvio da fila offline (mesmo `offline_uuid`): uma só baixa (Tarefa 3).
5. NF digitada duas vezes, ou com número com espaços/caixa diferente: recusada com mensagem clara (Tarefas 2 e 4).

---

### Tarefa 1: Corrigir a conclusão da compra com autorização

**Files:**
- Create: `dev/supabase/migrations/20261225_fn_material_purchase_complete.sql` (+ `_DOWN`, `_TESTE`), `dev/supabase/diag_compras_concluidas.sql`, `services/materials/purchasesService.complete.test.ts`, `views/Settings/Materials/MaterialPurchaseCompleteModal.test.tsx`
- Modify: `services/materials/purchasesService.ts:272`, `views/Settings/Materials/MaterialPurchaseCompleteModal.tsx`, `MaterialPurchasesTab.tsx:121`, `MaterialsDashboard.tsx:198`, `services/materials/warehouseService.ts`

**Interfaces — Produces:**
- `warehouses_materials.quantity` e `min_stock` em `numeric`; `v_materials.total_stock` em `numeric`.
- `fn_material_purchase_complete(p_id bigint, p_warehouse_id integer, p_quantity numeric, p_unit_price numeric) RETURNS void`
- `completeMaterialPurchase(id: string, data: { warehouseId: string; quantity: number; unitPrice: number }): Promise<void>`

Regras da função (`SECURITY DEFINER`, conferindo a mesma permissão que a tela exige hoje): trava a compra (`FOR UPDATE`); exige `status_id = 2`; `quantity > 0` e `unit_price > 0`; grava na compra `warehouse_id, quantity, unit_price, total_price, status_id = 3, concluded_at`; cria ou reativa a linha do par almoxarifado + material; `cost_avg = (saldo × cost_avg + p_quantity × p_unit_price) / (saldo + p_quantity)`; `materials.price_unit = p_unit_price`.

- [ ] **Step 1:** `_TESTE.sql`: saldo 10 a 40 no almoxarifado B e outro saldo no A; compra autorizada de 10 a 50 para B, concluída com 8 a 55 → B = 18, `cost_avg = round 46.6667`, A inalterado, compra com 8 / 55 / 440; sem linha de saldo → criada com 2,5; concluir de novo → erro; compra não autorizada → erro.
- [ ] **Step 2:** Testes Jest: `envia almoxarifado, quantidade e valor à RPC`; `erro da RPC é propagado e não notifica`; na janela, `aceita 2,5` e `onConfirm recebe os valores alterados`.
- [ ] **Step 3:** `npx jest --config jest.config.cjs purchasesService.complete MaterialPurchaseCompleteModal` → FAIL.
- [ ] **Step 4:** Implementar. As duas telas repassam `data`; a notificação "Compra Concluída" usa os valores confirmados; trocar `parseInt` de quantidades por `parseFloat`. `diag_compras_concluidas.sql` (só leitura) lista compras `status_id = 3` com material, almoxarifado pedido, quantidade e saldo atual por almoxarifado.
- [ ] **Step 5:** Jest PASS, verificação completa; usuário aplica a migration (esperado `TESTE OK`).
- [ ] **Step 6:** Commit `fix(compras): conclusão grava quantidade, valor e almoxarifado confirmados`.

### Tarefa 2: Processo por empresa, fornecedores, notas e saldo inicial

**Files:** Create `dev/supabase/migrations/20261226_create_materials_invoices.sql` (+ `_DOWN`, `_TESTE`)

**Interfaces — Consumes:** quantidades `numeric` (Tarefa 1). **Produces:**
- `cfg_companies.purchase_flow text NOT NULL DEFAULT 'direct' CHECK IN ('approval','direct')`; `UPDATE … = 'approval' WHERE id = 1`. Expor em `v_companies`.
- `materials_suppliers(id, provider_company_id NOT NULL, document text, name text NOT NULL, contact_name, phone, email, is_available, is_deleted, created_*/updated_*)`; `document` único por empresa quando preenchido (só dígitos).
- `materials_invoices(id, provider_company_id NOT NULL, supplier_id → materials_suppliers, number text, series text DEFAULT '', issued_at date NOT NULL, warehouse_id NOT NULL, is_opening bool DEFAULT false, file_path, file_name, status CHECK IN ('draft','finalized','cancelled'), finalized_at, finalized_user_id, created_*/updated_*)`; `supplier_id` e `number` obrigatórios quando `NOT is_opening`.
- `materials_invoices_items(id, invoice_id, material_id, quantity numeric > 0, unit_price numeric(15,4) >= 0, balance numeric >= 0 AND <= quantity)`; `balance = 0` enquanto rascunho.
- `orders_visits_assets_materials_lots(id, ovam_id ON DELETE CASCADE, invoice_item_id, quantity > 0, unit_price, created_at)`
- Em `orders_visits_assets_materials`: `stock_pending_qty numeric NOT NULL DEFAULT 0`, `is_price_manual boolean NOT NULL DEFAULT false`.
- `fn_materials_invoice_save(p_id bigint, p_invoice jsonb) RETURNS bigint` (`p_id` NULL cria rascunho; chaves `supplier_id, number, series, issued_at, warehouse_id, file_path, file_name, items:[{id?, material_id, quantity, unit_price}]`)
- `fn_materials_invoice_finalize(p_id bigint) RETURNS void`
- `fn_materials_invoice_cancel(p_id bigint) RETURNS void` (recusada com consumo)
- `fn_stock_sync(p_warehouse_id integer, p_material_id bigint) RETURNS void`: `quantity` = soma dos `balance` de notas finalizadas; `cost_avg` ponderado; cria a linha se faltar; usa `set_config('siges.stock_sync','on',true)`.
- `fn_stock_allocate_pending(p_material_id bigint) RETURNS void`: criada vazia; chamada ao finalizar e ao corrigir nota finalizada.
- `fn_stock_open_company(p_company_id bigint) RETURNS void`: saldo inicial.
- Rota `materials_invoices` (modelo `20261105_…_route_and_permissions.sql`). RLS: SELECT nas quatro tabelas novas só para a empresa dona com `view`, ou super admin; escrita de fornecedores por `create/edit/delete` na própria empresa; demais escritas só por funções `SECURITY DEFINER`.

Regras: só empresa `'direct'`; fornecedor, almoxarifado e materiais da mesma empresa; locks `pg_advisory_xact_lock(hashtext('stock'), material_id::int)` em ordem de id; `materials.price_unit` = valor da nota finalizada de emissão mais recente. Nota finalizada editada: item consumido não muda material nem preço, e `quantity` não fica abaixo do usado.

Saldo inicial: linhas não excluídas com `quantity > 0` de empresa `'direct'` viram nota `is_opening` finalizada (uma por almoxarifado), ao `cost_avg`. Gatilho em `cfg_companies`: mudar para `'direct'` chama `fn_stock_open_company`; voltar para `'approval'` com notas não iniciais é recusado; só super admin altera a coluna. Gatilho em `warehouses_materials`, só para empresa `'direct'`, fora da sincronização: `INSERT` com `quantity > 0` cria lote inicial; `UPDATE OF quantity` em material com lote levanta `'Saldo controlado por nota fiscal: registre ou corrija a nota.'`.

Antes de aplicar, rodar consulta (incluída no cabeçalho) de solicitações de compra abertas (`status_id IN (1,2)`) de empresas `'direct'`: o usuário conclui ou cancela.

- [ ] **Step 1:** `_TESTE.sql` (super admin via `set_config('request.jwt.claims', …)`): empresa 1 = `'approval'`; rascunho não altera saldo; finalizar 10 × 50 → saldo 10, `cost_avg` 50; segunda 10 × 60 → 20 e 55; número `' 123 '` repetido → `unique_violation`, e permitido após cancelar a primeira; finalizar duas vezes → erro; cancelar sem consumo → saldo volta; `UPDATE` direto de `quantity` em empresa `'direct'` → erro, na empresa 1 → aceito; fornecedor ou material de outra empresa → erro; salvar nota para empresa `'approval'` → erro.
- [ ] **Step 2:** Escrever migration e `_DOWN` (índice único parcial em empresa + fornecedor + `lower(btrim(number))` + série `WHERE status <> 'cancelled' AND NOT is_opening`; auditoria `fc_audit_log`).
- [ ] **Step 3:** Usuário aplica e testa. Esperado: `TESTE OK`.
- [ ] **Step 4:** Commit `feat(estoque): compra direta, fornecedores, notas e saldo inicial`.

### Tarefa 3: Baixa PEPS, preço e pendências

**Files:** Create `dev/supabase/migrations/20261227_trg_materials_stock_consumption.sql` (+ `_DOWN`, `_TESTE`)

**Interfaces — Consumes:** `fn_stock_sync`, tabelas. **Produces:** `fn_stock_apply(p_ovam_id bigint) RETURNS void`, corpo de `fn_stock_allocate_pending`.

Gatilhos em `orders_visits_assets_materials` (`SECURITY DEFINER`): `AFTER INSERT`; `AFTER UPDATE OF amount, material_id, is_deleted`; `BEFORE DELETE` (devolve tudo); `BEFORE UPDATE OF value_unit` (marca `is_price_manual` quando o valor muda e a escrita não é interna).

Algoritmo de `fn_stock_apply`:
1. Material de empresa `'approval'` ou sem item de nota finalizada: não faz nada.
2. Trava por material. Lançamento criado antes do primeiro lote do material, sem apropriação nem pendência, é ignorado mesmo se editado (visitas anteriores não mudam).
3. `alvo` = 0 se excluída, senão `amount`; se `material_id` mudou, devolver tudo antes.
4. Se apropriado > alvo: devolver da apropriação mais recente (maior id) para a mais antiga.
5. Se apropriado < alvo: consumir lotes de notas finalizadas da empresa do material, ordem `is_opening DESC, issued_at, invoice_item.id`.
6. `stock_pending_qty` = alvo − apropriado.
7. Se não excluída, não manual, visita aberta e há apropriação:
   `value_unit = (Σ qtd×preço + pendente × materials.price_unit) / alvo`, escrito com `siges.stock_sync` ligado. O gatilho existente recalcula `value_total`.
8. `fn_stock_sync` nos almoxarifados tocados.

`fn_stock_allocate_pending`: linhas não excluídas do material com `stock_pending_qty > 0`, ordem `created_at, id`, chamando `fn_stock_apply`.

- [ ] **Step 1:** `_TESTE.sql`, sobre uma visita aberta e material de teste (A/D 1):
  - NF 10 × 50; lançar 2 → saldo 8, `value_total` 100; lançar 1 em outro ativo → saldo 7.
  - Exemplo das duas notas: NF A 10 × 50 (9 usados), NF B 10 × 60; lançar 3 → apropriações 1×50 e 2×60, `round(value_total,2) = 170.00`.
  - Editar 3 → 5 → 1 → 3: mesmas apropriações e saldos do primeiro 3.
  - Editar só `discount`/`comments`: `is_price_manual = false`. Alterar `value_unit` para 99: `true`; mudar `amount` mantém 99.
  - `is_deleted = true` e `DELETE`: saldo devolvido.
  - Saldo 1, lançar 4: pendente 3; nova NF 10 × 70: pendente 0 e preço recalculado.
  - Mesmo caso com `ov_costs_status = 'approved'`: pendente 0, `value_unit` inalterado.
  - `INSERT` repetido com o mesmo `offline_uuid` → `unique_violation`, saldo baixado uma vez.
  - Material sem nota, ou da empresa 1: `value_unit` enviado preservado, pendente 0.
  - Nota em rascunho não é consumida.
- [ ] **Step 2:** Escrever migration e `_DOWN`.
- [ ] **Step 3:** Usuário aplica e testa. Esperado: `TESTE OK`. Pedir também teste manual com duas abas do SQL Editor consumindo o mesmo lote: a segunda espera e o saldo não fica negativo.
- [ ] **Step 4:** Commit `feat(estoque): baixa PEPS pelos materiais das visitas`.

### Tarefa 4: Serviços de fornecedores e notas

**Files:** Create `services/materials/suppliersService.ts`, `invoicesService.ts`, `invoicesService.test.ts`; Modify `services/dataService.ts`, `types/index.ts`, `services/companies/companiesService.ts`

**Interfaces — Produces** (todos com proxy no `dataService`):
- Tipos `Supplier { id, document, name, contactName, phone, email, isAvailable }`, `MaterialInvoice` (com `status: 'draft'|'finalized'|'cancelled'`), `MaterialInvoiceItem { id?, materialId, materialDescription?, quantity, unitPrice, balance? }`, `MaterialInvoiceInput { supplierId, number, series, issuedAt, warehouseId, file?: File, items }`, `StockStatementEntry { date, kind: 'entry'|'use', quantity, unitPrice, invoiceNumber, visitId?, assetDescription? }`, `StockPending { ovamId, materialId, materialDescription, quantity, visitId, createdAt }`, `LaunchOrigin { ovamId, invoiceNumber, supplierName, quantity, unitPrice }`, `Company.purchaseFlow: 'approval'|'direct'`
- `getSuppliers()`, `saveSupplier(data: Partial<Supplier>): Promise<Supplier>`, `deleteSupplier(id)` (lógica)
- `getMaterialInvoices(): Promise<MaterialInvoice[]>`
- `saveMaterialInvoice(id: string | null, input): Promise<string>` / `finalizeMaterialInvoice(id)` / `cancelMaterialInvoice(id)`
- `getMaterialLots(materialId): Promise<MaterialInvoiceItem[]>` (saldo > 0)
- `getMaterialStatement(materialId): Promise<StockStatementEntry[]>`
- `getStockPendings(): Promise<StockPending[]>`
- `getLaunchOrigins(ovamIds: string[]): Promise<LaunchOrigin[]>`
- `getMyPurchaseFlow(): Promise<'approval'|'direct'>`

- [ ] **Step 1:** Testes (mock como em `materialsService.comments.test.ts`): `salva pela RPC com chaves snake_case e número sem espaços`; `traduz nota duplicada` (`23505` → `'Esta nota fiscal já foi registrada para o fornecedor.'`); `envia o anexo antes e grava caminho e nome`, e falha no upload não chama a RPC; `grava documento do fornecedor só com dígitos`; `getLaunchOrigins([])` não consulta.
- [ ] **Step 2:** `npx jest --config jest.config.cjs services/materials/invoicesService.test.ts` → FAIL.
- [ ] **Step 3:** Implementar. Anexo por `uploadFile` (`services/media/r2Service.ts`) em `materials/invoices/<empresa>/`.
- [ ] **Step 4:** PASS e verificação completa.
- [ ] **Step 5:** Commit `feat(estoque): serviços de fornecedores e notas`.

### Tarefa 5: Telas de fornecedores e compra direta

**Files:**
- Create em `views/Settings/Materials/Invoices/`: `SuppliersList.tsx`, `SupplierFormModal.tsx`, `MaterialInvoicesList.tsx`, `MaterialInvoiceForm.tsx`, `MaterialInvoiceDetailsModal.tsx`, `MaterialInvoiceForm.test.tsx`
- Modify: `app/routes.tsx`, `App.tsx` (telas `material-suppliers`, `material-invoices`, `material-invoice-form`), `MaterialsDashboard.tsx`, `MaterialDetails.tsx`, tela de cadastro de empresa

**Interfaces — Consumes:** Tarefa 4; `getWarehouses()`, `getAvailableMaterials()`. **Produces:** `<MaterialInvoiceForm invoiceId?: string; initial?: MaterialInvoice; onSaved(): void; onCancel(): void />`.

Rodapé do formulário: quantidade de itens, soma das quantidades, valor total; botões `Salvar rascunho` e `Finalizar e dar entrada` (com confirmação). Fluxo `'direct'`: mostra Fornecedores e Notas de entrada e oculta solicitações de compra; `'approval'`: tela como hoje. Cadastro de empresa: campo "Processo de compra" (`Compra com autorização` / `Compra direta`), só super admin.

- [ ] **Step 1:** Testes: `totaliza 2 itens, quantidade 14 e R$ 620,00` (10 × 50 e 4 × 30); `salvar rascunho não finaliza`; `finalizar salva e depois finaliza`; `exige fornecedor, número, data, almoxarifado e um item`; `aceita quantidade 2,5`; `item consumido tem preço e material desabilitados`; `fluxo approval não mostra notas; direct não mostra solicitações`.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar. Acesso por `canView('materials_invoices')`; modais com `useBackToClose`; listas com `useQuery` (chaves `['materialSuppliers']`, `['materialInvoices']`).
- [ ] **Step 4:** PASS e verificação completa.
- [ ] **Step 5:** Commit `feat(estoque): telas de fornecedores e compra direta`.

### Tarefa 6: Lançamento no ativo, cópia e offline

**Files:** Modify `views/OrderVisit/OrderVisitAsset/OrderVisitAssetMaterials.tsx` (+ `.test.tsx`), `services/materials/materialsService.ts`, `services/orders/visitsService.ts` (cópia, ~l. 2090), `services/offline/offlineFlowOps.ts` (+ teste), `types/index.ts`

**Interfaces — Consumes:** `getLaunchOrigins`. **Produces:** `OrderVisitAssetMaterial.stockPendingQty: number`, `.isPriceManual: boolean` (lidos da tabela junto com `comments`); `Material.totalStock?: number` em `getAvailableMaterials`.

- [ ] **Step 1:** Testes:
  - `mostra saldo no resultado da busca`
  - `mostra "Pendente de nota: 3" e a origem "NF 123 · 2 × R$ 50,00"`
  - `após salvar quantidade recarrega o valor unitário do servidor`
  - `ao salvar só a quantidade não envia valueUnit`
  - `sem internet mostra "Preço provisório"`
  - cópia: `leva is_price_manual`
  - offline: item local nasce com `stockPendingQty: 0`, `isPriceManual: false`
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar. Hoje `useCostRowEditor` só busca o total; após gravar, atualizar também `valueUnit` e pendência sem sobrescrever campo em edição. Falha em `getLaunchOrigins` (offline ou sem permissão) apenas oculta a origem.
- [ ] **Step 4:** PASS e verificação completa.
- [ ] **Step 5:** Commit `feat(estoque): saldo, origem e pendência no material do ativo`.

### Tarefa 7: Saldo por nota, extrato, pendências, custos e ajustes de estoque

**Files:** Create `views/Settings/Materials/Invoices/MaterialStockPendingList.tsx`, `MaterialLotsSection.tsx` (+ `MaterialLotsSection.test.tsx`); Modify `MaterialDetails.tsx`, `MaterialsDashboard.tsx`, `app/routes.tsx`, `App.tsx` (tela `material-stock-pending`), `views/OrderVisit/OrderVisitFinancialDetail.tsx`, `services/materials/warehouseService.ts`, `materialsImportService.ts`

**Interfaces — Consumes:** Tarefas 4 e 6.

- [ ] **Step 1:** Testes: `lista saldo por nota na ordem de consumo`; `extrato mostra entrada e uso com visita e ativo`; `saldo de material controlado não é editável (estoque mínimo continua)`; no financeiro, `mostra a NF de origem do material`; `updateWarehouseMaterial sem quantity não envia a coluna`.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar. Bloqueio de saldo só para fluxo `'direct'`; conferir que a importação aceita fração.
- [ ] **Step 4:** PASS, verificação completa e `npm run build`.
- [ ] **Step 5:** Atualizar `dev/docs_project/ALMOXARIFADO_CONTROLE_ESTOQUE.md` com um aviso apontando para a spec. Commit `feat(estoque): saldo por nota, extrato e pendências`.

---

## Publicação

1. **Tarefa 1** pode ir sozinha: aplicar a `20261225` e publicar o app em seguida. Rodar `diag_compras_concluidas.sql` e conferir com o estoque físico **antes** da etapa 2, pois os saldos das empresas em compra direta viram saldo inicial.
2. **Tarefas 2 a 7:** aplicar `20261226` e `20261227` juntas, em horário sem uso, e publicar o app em seguida.
