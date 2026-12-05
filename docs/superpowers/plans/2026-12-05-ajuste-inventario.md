# Ajuste de inventário — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Corrigir quantidade e preço do saldo em material controlado por nota, com motivo e autor, sem alterar o histórico.

**Architecture:** Tudo passa pela RPC `fn_material_adjust`. Saída reduz o saldo de lotes; entrada e correção de preço criam lotes em "notas de ajuste" (`materials_invoices.is_adjustment`), que mantêm a posição na fila PEPS. Cada ajuste fica registrado em tabelas próprias, lidas pelo extrato.

**Tech Stack:** PostgreSQL (PL/pgSQL), React 19 + TypeScript, TanStack Query, Jest.

**Spec:** `docs/superpowers/specs/2026-12-05-ajuste-inventario-design.md`

## Global Constraints

- Só material controlado (`fc_stock_is_controlled`) de empresa em compra direta. Empresa em compra com autorização não muda.
- Ajuste é definitivo: sem `UPDATE`/`DELETE` pela aplicação. Saldo nunca negativo. Apropriações e valores de visitas aprovadas ou arquivadas não mudam.
- Tipos: `'out' | 'in' | 'price'`. Motivos: `'loss' | 'breakage' | 'count' | 'typo' | 'supplier_return' | 'other'` (na tela: Perda, Quebra, Diferença de contagem, Erro de digitação, Devolução ao fornecedor, Outro). `justification` obrigatória.
- Permissão própria `materials_adjustments`: `view` e `create`.
- Migrations manuais, com `_DOWN`, `_TESTE` (`BEGIN … ROLLBACK`) e ensaio concatenado que não grava (`dev/supabase/ensaio_ajuste.sql`). Funções com `SET search_path TO 'public'`; `SECURITY DEFINER` revogadas de `PUBLIC, anon`.
- Antes de `CREATE OR REPLACE`, partir da versão mais recente da função (20261226/20261227/20261230) e conferir no banco vivo.
- Não criar coluna lida pela `v_companies` ou por tela sem login sem conceder a `anon` (ver 20261228).
- Verificação antes de cada commit: `npx tsc --noEmit && npm test && npm run lint:eslint`. Branch `feat/ajuste-inventario`.

## Review Focus

1. Visita devolve peças de um lote com preço corrigido duas vezes: caem no último lote, sem estourar `balance <= quantity` (Task 1).
2. Saída maior que o saldo do almoxarifado, mesmo havendo saldo em outro: recusada sem alterar nada (Task 2).
3. Toque duplo em "Confirmar ajuste": um só ajuste (Task 4).
4. Ajuste simultâneo a uma baixa do mesmo material: saldo coerente, nunca negativo (Task 2, teste manual).
5. Corrigir o preço de nota antiga não muda o preço de catálogo (Task 2).

---

### Task 1: Estrutura, ordem da fila e devolução

**Files:** Create `dev/supabase/migrations/20261231_materials_adjustments_schema.sql` (+ `_DOWN`, `_TESTE`)

**Interfaces — Produces:**
- `materials_adjustments(id identity, provider_company_id, warehouse_id, material_id, type, reason, justification, quantity numeric, old_price numeric(15,4), new_price numeric(15,4), source_item_id → materials_invoices_items, created_user_id, created_at)`
- `materials_adjustments_lots(id identity, adjustment_id ON DELETE CASCADE, invoice_item_id, quantity numeric)`: negativo = retirado do lote, positivo = lote criado.
- `materials_invoices.is_adjustment boolean NOT NULL DEFAULT false`; `materials_invoices_identificacao_ck` passa a aceitar `is_adjustment`; `ux_materials_invoices_number` passa a ignorar `is_adjustment`.
- `materials_invoices_items`: `fifo_opening boolean`, `fifo_date date`, `fifo_id bigint`, `replaced_by_item_id bigint → materials_invoices_items`.
- `fn_stock_apply`: ordem `COALESCE(i.fifo_opening, n.is_opening) DESC, COALESCE(i.fifo_date, n.issued_at), COALESCE(i.fifo_id, i.id), i.id`.
- `fn_stock_release`: credita o lote final da cadeia `replaced_by_item_id`; quando ele difere do lote de origem, soma em `quantity` e `balance`; sincroniza o almoxarifado do lote creditado.
- `fn_stock_refresh`: preço de catálogo vem da nota mais recente com `NOT is_opening AND NOT is_adjustment`, usando o preço do lote final da cadeia.
- Rota `materials_adjustments` e `fc_materials_adjustments_can(p_company_id bigint, p_action varchar) RETURNS boolean` (molde: `fc_materials_invoices_can`). RLS: `SELECT` nas duas tabelas por `view`; sem escrita direta.

- [ ] **Step 1:** `_TESTE.sql` (super admin via `request.jwt.claims`, empresa e material de teste como no TESTE da 20261227): montar à mão uma cadeia A → B → C com `replaced_by_item_id`, apropriação em A; excluir o lançamento → C ganha a quantidade em `quantity` e `balance`, A e B inalterados. Lote com `fifo_date` anterior é consumido primeiro. Duas notas de ajuste com mesmo fornecedor e número são aceitas. `SET LOCAL ROLE anon` → `SELECT` em `materials_adjustments` negado.
- [ ] **Step 2:** Escrever migration e `_DOWN`.
- [ ] **Step 3:** Commit `feat(estoque): estrutura dos ajustes de inventário`.

### Task 2: RPC de ajuste

**Files:** Create `dev/supabase/migrations/20261232_fn_material_adjust.sql` (+ `_DOWN`, `_TESTE`), `dev/supabase/ensaio_ajuste.sql`

**Interfaces — Consumes:** Task 1; `fn_stock_lock`, `fn_stock_sync`, `fn_stock_allocate_pending`. **Produces:** `fn_material_adjust(p jsonb) RETURNS bigint`, chaves `type, warehouse_id, material_id, quantity, unit_price, invoice_item_id, reason, justification`.

Regras:
- Exige `create`, material controlado, `justification` não vazia; trava do material antes de ler saldos.
- `out`: `quantity > 0`; com `invoice_item_id`, só dele; sem, na ordem PEPS do almoxarifado. Maior que o disponível → erro `'Saldo insuficiente no almoxarifado.'`.
- `in`: `quantity > 0`, `unit_price >= 0`. Cria nota de ajuste `finalized` com um lote. Com `invoice_item_id`: copia fornecedor, número, série e `issued_at`; `fifo_*` iguais aos efetivos da origem. Sem: `number = 'AJUSTE'`, `supplier_id` NULL, emissão hoje. Depois sincroniza e atende pendências.
- `price`: `invoice_item_id` com `balance > 0`, preço novo diferente. Cria lote com o saldo restante e o preço novo (mesmos `fifo_*`), zera o saldo da origem, grava `replaced_by_item_id`. Atualiza `materials.price_unit` só se a origem pertence à nota mais recente do material. `quantity` do ajuste = saldo movido.

- [ ] **Step 1:** `_TESTE.sql`: NF A 10 × 50 e NF B 10 × 60, 3 usados em visita. `out 2` → A saldo 5; `out 50` → erro e saldos intactos; `out` indicando B; `in 2` ligado a A a 50 → consumido antes de B; `in 1` sem nota a 70 → consumido por último; pendência atendida por `in`; `price` em A para 45 → lançamento antigo continua 50, novo consumo sai a 45, saldo do almoxarifado igual, catálogo continua 60; `price` em B para 65 → catálogo 65; devolver a visita antiga → volta ao lote de 45; visita aprovada não muda; sem justificativa, material não controlado, empresa 1 e usuário sem permissão → erro.
- [ ] **Step 2:** Escrever migration, `_DOWN` e gerar o ensaio (20261231 + 20261232 + os dois testes, sem `BEGIN/COMMIT/ROLLBACK` internos, terminando em `SELECT 'ENSAIO OK'; ROLLBACK;`).
- [ ] **Step 3:** Usuário roda o ensaio. Esperado: `ENSAIO OK`. Depois da publicação, teste manual em duas abas: ajuste de saída e baixa do último item ao mesmo tempo.
- [ ] **Step 4:** Commit `feat(estoque): RPC de ajuste de inventário`.

### Task 3: Serviço e extrato

**Files:** Create `services/materials/adjustmentsService.ts` (+ `.test.ts`); Modify `services/materials/invoicesService.ts`, `services/dataService.ts`, `types/index.ts`, `utils/materialLedger.ts` (+ `.test.ts`), `utils/launchOrigins.ts`

**Interfaces — Produces:**
- `AdjustmentInput { type: 'out'|'in'|'price'; warehouseId, materialId: string; quantity?: number; unitPrice?: number; invoiceItemId?: string; reason: AdjustmentReason; justification: string }`
- `adjustMaterialStock(input: AdjustmentInput): Promise<string>` e `getMaterialAdjustments(materialId: string): Promise<StockStatementEntry[]>`
- `StockStatementEntry.kind`: `'entry'|'use'|'adjust_in'|'adjust_out'|'price'`, mais `id?, reason?, justification?, userName?, oldPrice?`
- `Ledger` ganha `adjustments: number` (líquido). `buildLedger`: `adjust_in` soma, `adjust_out` subtrai, `price` não muda o saldo; ajustes não são agrupados.
- `getMaterialStatement`: entradas só de `is_adjustment = false`. `getMaterialInvoices`: exclui notas de ajuste. Rótulo de lote sem nota: `'Ajuste'` (`invoiceTitle` não prefixa "NF"). `MaterialInvoiceItem.isAdjusted?: boolean`.

- [ ] **Step 1:** Testes: `envia snake_case e justificativa sem espaços`; `erro da RPC chega com a mensagem do banco`; ledger: entrada 10, uso 3, saída 2, entrada de ajuste 1, preço → saldo 6, `adjustments = -1`; duas saídas iguais viram duas linhas; `invoiceTitle('Ajuste') === 'Ajuste'`.
- [ ] **Step 2:** Rodar → FAIL. **Step 3:** Implementar (proxy no `dataService`). **Step 4:** PASS e verificação completa.
- [ ] **Step 5:** Commit `feat(estoque): serviço de ajustes e extrato`.

### Task 4: Telas

**Files:** Create `views/Settings/Materials/Invoices/MaterialAdjustModal.tsx` (+ `.test.tsx`); Modify `views/Settings/Materials/MaterialDetails.tsx`, `Invoices/MaterialStatementModal.tsx`, `Invoices/MaterialInvoiceDetailsModal.tsx`, `Invoices/MaterialLotsSection.test.tsx`

**Interfaces — Consumes:** Task 3. **Produces:** `<MaterialAdjustModal material; warehouse: { id; description; quantity }; onClose(); onSaved() />`.

Botão `Ajustar` (rótulo acessível `Ajustar estoque de <almoxarifado>`) no cartão do almoxarifado quando o material é controlado e `canCreate('materials_adjustments')`. Campos numéricos com `maskedNumber`/`twoDecimals`. Confirmação: `'O ajuste é definitivo. Um erro só se corrige com outro ajuste.'`. Após salvar, invalidar `['materialLots', id]`, `['materialStatement', id]` e `['materialAdjustments', id]` e recarregar os saldos.

- [ ] **Step 1:** Testes: `saída mostra saldo antes 8 e depois 6`; `saída maior que o saldo não envia`; `entrada com nota sugere o preço dela`; `correção de preço exige nota e preço diferente`; `exige motivo e justificativa`; `toque duplo em confirmar envia uma vez`; `sem permissão não há botão`; extrato: `mostra ajuste com motivo, justificativa e autor` e `correção de preço mostra antigo e novo sem mudar saldo`, totais com quadro `Ajustes`; detalhes da nota: `item ajustado traz o aviso "Ajustado"`.
- [ ] **Step 2:** Rodar → FAIL. **Step 3:** Implementar (modal padrão, `useQuery` para os lotes do almoxarifado). **Step 4:** PASS, verificação completa e `npm run build`.
- [ ] **Step 5:** Commit `feat(estoque): tela de ajuste de inventário`.

---

## Publicação

1. Rodar `ensaio_ajuste.sql`. 2. Aplicar `20261231` e `20261232`. 3. Publicar o app. 4. Conceder `materials_adjustments` em Permissões só a quem deve ajustar.
