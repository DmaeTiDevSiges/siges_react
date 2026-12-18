# NFs de serviço — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cadastro de NFs de serviço com saldo, associação ao serviço da visita com abatimento = quantidade × valor unitário do próprio serviço, e fornecedor único com tipo.

**Architecture:** Duas tabelas novas, gravadas só por funções `SECURITY DEFINER`; o saldo é derivado dos serviços associados. `materials_suppliers` ganha `supplier_type` e a RLS passa a aceitar as duas permissões. Serviço próprio exposto pelo `dataService`, tela própria, e um componente encaixado em cada serviço da visita.

**Tech Stack:** React 19, TypeScript, TanStack Query, Supabase/Postgres, R2, Jest + Testing Library.

**Spec:** [2026-12-17-nf-servico-design.md](../specs/2026-12-17-nf-servico-design.md)

## Global Constraints

- Textos de tela e comentários em pt-BR. Imports relativos no app.
- Nenhuma query no `dataService`: proxy `nome: (...args: Parameters<typeof svc.nome>): ReturnType<typeof svc.nome> => svc.nome(...args)`.
- Leitura com `useQuery`. Não alterar `networkMode`. Datas com `formatDateInBrazil`.
- PDF com `PDFButton`/`InvoiceAttachmentButton`; exclusão com `ConfirmDeleteModal` e botão vermelho.
- Valor abatido = `round(amount × value_unit, 2)` do próprio serviço da visita, nunca digitado nem gravado; o A/D não entra. No máximo uma NF por serviço. A cobrança do serviço (`value_unit`, `discount`, `value_total`) nunca é alterada.
- Tipos de fornecedor: `supplier`, `service`, `both`. Situações da NF: `draft`, `finalized`, `cancelled`.
- Permissão: rota `services_invoices`. Associar exige também `orders_visits_costs` (view).
- Migration aplicada **pelo usuário**, um passo por vez. Não fazer push nem deploy.
- Antes de cada commit: `npx tsc --noEmit && npm test && npm run lint:eslint`.

## Review Focus

1. Duas pessoas abatem da mesma NF quase juntas: a segunda recebe "Saldo insuficiente" e a lista recarrega com o saldo novo. (Tasks 1 e 5)
2. Serviço ainda não sincronizado (id temporário) ou aparelho sem internet: sem botão de associar e sem erro na tela de serviços. (Task 5)
3. Serviço com NF tem quantidade ou valor aumentado além do saldo, inclusive na sincronização offline: recusa com mensagem clara, o cartão volta ao valor anterior e a fila não trava em silêncio. (Tasks 1 e 5)
4. CNPJ já cadastrado com o outro tipo, que o usuário não enxerga: oferta de mudar para Ambos, não um erro sem saída. (Tasks 1 e 2)
5. Multiplicação quebrada (`7,70 × 47,49 = 365,673`): tela e banco mostram 365,67. (Tasks 1 e 3)

## Mapa de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `dev/supabase/migrations/20261256_services_invoices.sql`, `_DOWN.sql`, `_TESTE.sql` | banco |
| `types/index.ts` | tipos e rótulos de auditoria |
| `services/materials/suppliersService.ts`, `SupplierFormModal.tsx`, `SuppliersList.tsx`, `MaterialInvoiceForm.tsx` | tipo do fornecedor |
| `utils/serviceInvoices.ts` | cálculo do abatimento e do saldo |
| `services/servicesInvoices/servicesInvoicesService.ts`, `services/dataService.ts` | acesso a dados |
| `views/ServicesInvoices/ServicesInvoicesScreen.tsx` | abas NFs e Prestadores |
| `views/ServicesInvoices/ServicesInvoicesList.tsx`, `ServiceInvoiceForm.tsx`, `ServiceInvoiceDetailsModal.tsx` | lista, formulário e detalhe |
| `components/reports/{VisitReportPDFButton,BatchVisitReportPDFButton,VisitReportDocument}.tsx` | número da NF no PDF |
| `components/ordersVisits/ordersVisitsCosts/VisitServiceInvoice.tsx` | associação no serviço da visita |

---

### Task 0: Branch isolada

- [ ] **Step 1:** A árvore atual tem outro assunto. Criar worktree a partir de `main` com `superpowers:using-git-worktrees`, branch `feat/nf-servico`.
- [ ] **Step 2:** Copiar a spec e este plano e commitar por caminho: `docs(nf-serviço): design e plano`.
- [ ] **Step 3:** Rodar a verificação padrão. Falha prévia é registrada antes de seguir.

### Task 1: Banco

**Files:** Create `dev/supabase/migrations/20261256_services_invoices.sql`, `_DOWN.sql`, `_TESTE.sql`. A 20261255 está reservada pelo plano de orçamentos; confirmar que a 20261256 segue livre.

**Interfaces — Produces:**
- `materials_suppliers.supplier_type`
- `fn_supplier_type_conflict(p_company_id bigint, p_document text, p_type text) RETURNS TABLE (id bigint, name text)`
- `fn_supplier_add_type(p_id bigint, p_type text) RETURNS void`
- `fn_services_invoice_save(p_id bigint, p_invoice jsonb) RETURNS bigint` (chaves `supplier_id`, `number`, `issued_at`, `description`, `amount`, `file_path`, `file_name`)
- `fn_services_invoice_finalize(p_id bigint) RETURNS void`
- `fn_services_invoice_cancel(p_id bigint) RETURNS void`
- `fn_visit_service_invoice_link(p_ovs_id bigint, p_invoice_id bigint) RETURNS bigint` (inclui ou troca a NF do serviço)
- `fn_visit_service_invoice_unlink(p_ovs_id bigint) RETURNS void`
- `fn_visit_service_invoice_numbers(p_ov_id bigint) RETURNS TABLE (ovs_id bigint, number text)`
- `fc_services_invoice_used(p_invoice_id bigint, p_except_ovs_id bigint DEFAULT NULL) RETURNS numeric` (interna)

Modelo de estilo: `20261226_create_materials_invoices.sql` (idempotente, `BEGIN/COMMIT`, `REVOKE/GRANT`, `setval` de `cfg_routes`, `NOTIFY pgrst`).

- [ ] **Step 1:** Conferir no banco vivo as colunas usadas de `orders_visits_services` (`id`, `ov_id`, `amount`, `value_unit`, `is_deleted`), `orders_visits` (`ov_is_filed`, `ov_costs_status`, `is_canceled`, `is_deleted`, ligação com `orders`), `orders` (`provider_company_id`, `contract_id`, `status_id`) e `contracts.provider_company_id`, e se algum fornecedor já tem tipo. Sem o MCP `supabase-ro`, entregar ao usuário um `SELECT` em `information_schema.columns`.

- [ ] **Step 2: Tabelas**

```sql
ALTER TABLE public.materials_suppliers
    ADD COLUMN IF NOT EXISTS supplier_type text NOT NULL DEFAULT 'supplier'
        CHECK (supplier_type IN ('supplier', 'service', 'both'));

CREATE TABLE IF NOT EXISTS public.services_invoices (
    id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    provider_company_id bigint NOT NULL REFERENCES public.cfg_companies(id),
    supplier_id bigint NOT NULL REFERENCES public.materials_suppliers(id),
    number text NOT NULL CHECK (btrim(number) <> ''),
    issued_at date NOT NULL,
    description text NOT NULL CHECK (btrim(description) <> ''),
    amount numeric(14,2) NOT NULL CHECK (amount > 0),
    file_path text,
    file_name text,
    status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'finalized', 'cancelled')),
    finalized_at timestamp, finalized_user_id bigint REFERENCES public.users(id) ON DELETE SET NULL,
    created_at timestamp DEFAULT timezone('America/Sao_Paulo', now()),
    created_user_id bigint REFERENCES public.users(id) ON DELETE SET NULL,
    updated_at timestamp, updated_user_id bigint REFERENCES public.users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.orders_visits_services_invoices (
    id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    ovs_id bigint NOT NULL UNIQUE REFERENCES public.orders_visits_services(id) ON DELETE CASCADE,
    invoice_id bigint NOT NULL REFERENCES public.services_invoices(id),
    created_at timestamp DEFAULT timezone('America/Sao_Paulo', now()),
    created_user_id bigint REFERENCES public.users(id) ON DELETE SET NULL,
    updated_at timestamp, updated_user_id bigint REFERENCES public.users(id) ON DELETE SET NULL
);
```

  Índice único parcial `ux_services_invoices_number` em (`provider_company_id`, `supplier_id`, número normalizado com a mesma expressão de `ux_materials_invoices_number`) `WHERE status <> 'cancelled'`. Índices em `services_invoices(supplier_id)` e em `orders_visits_services_invoices(invoice_id)`.

- [ ] **Step 3: Acesso**
  - `fc_services_invoices_can(p_company_id, p_action)`: igual a `fc_materials_invoices_can`, com a rota `services_invoices`.
  - `fc_suppliers_can(p_company_id, p_type, p_action)`: materiais se o tipo é `supplier` ou `both`; serviços se é `service` ou `both`.
  - Recriar as três políticas de `materials_suppliers` com `fc_suppliers_can(provider_company_id, supplier_type, …)`, mantendo `edit` ou `delete` no UPDATE.
  - Tabelas novas: RLS ligada, `REVOKE ALL`, só `GRANT SELECT` para `authenticated`. SELECT da NF: `fc_services_invoices_can(provider_company_id, 'view')`. SELECT da associação: `EXISTS` da NF visível.

- [ ] **Step 4: Gatilhos** (`SECURITY DEFINER`)
  - `materials_invoices`, antes de INSERT ou UPDATE de `supplier_id`: trava o fornecedor com `FOR SHARE` e recusa tipo `service`: `'Este cadastro é só de prestador de serviço.'`.
  - `materials_suppliers`, antes de UPDATE de `supplier_type` ou `is_deleted`: recusa tirar um tipo, ou excluir, havendo NF não cancelada correspondente: `'Existem NFs de entrada deste fornecedor.'` ou `'Existem NFs de serviço deste prestador.'`.
  - Devolução do saldo, apagando as associações: `orders_visits_services` quando `is_deleted` vira `true`; `orders_visits` quando `is_canceled` ou `is_deleted` vira `true`; `orders` quando `status_id` vira 7 (mesmo critério da 20261227). A exclusão física já cai no `CASCADE`.
  - `orders_visits_services`, **depois** de UPDATE de `amount` ou `value_unit` (o gatilho BEFORE existente pode alterar a quantidade): se há NF associada e o abatido aumentou, trava a NF `FOR UPDATE` e recusa acima do saldo: `'A NF associada a este serviço não tem saldo para este valor.'`. A mensagem não revela número nem saldo, porque quem edita pode não ter acesso à NF. Redução nunca é recusada.
  - `fc_audit_log` nas duas tabelas novas.

- [ ] **Step 5: Funções da NF**
  - `save`: empresa = a do fornecedor. Exige `create` (novo) ou `edit`; fornecedor não excluído de tipo `service` ou `both`, travado com `FOR SHARE`; e situação `draft`, senão `'Nota finalizada não pode ser editada.'`.
  - `finalize`: `create` ou `edit`; situação `draft`; `file_path` termina em `.pdf`, senão `'Anexe o PDF da NF para finalizar.'`.
  - `cancel`: `delete`; NF travada; com associação: `'NF já usada em visitas não pode ser excluída.'`.
  - `fn_supplier_type_conflict`: exige `create` no tipo pedido; devolve o fornecedor da empresa com o documento se o tipo atual não cobre o pedido, senão vazio. `fn_supplier_add_type`: mesma permissão; muda para `both`.

- [ ] **Step 6: Associação.** `fn_visit_service_invoice_link`, nesta ordem:
  1. Trava a linha do serviço `FOR UPDATE`; inexistente ou excluída: `'Serviço da visita não encontrado.'`.
  2. Visita com custos aprovados, arquivada, cancelada ou excluída, ou OS cancelada: `'Esta visita não aceita alteração de NF.'`.
  3. Trava a NF `FOR UPDATE`. Exige `fc_services_invoices_can(empresa, 'view')`, `fc_has_route_permission('orders_visits_costs', 'view')` ou super, e situação `finalized`.
  4. Empresa da NF = `COALESCE(orders.provider_company_id, contracts.provider_company_id)`, senão `'A NF não é da prestadora desta OS.'`.
  5. Abatido do serviço, `round(amount * value_unit, 2)`, maior que zero, senão `'Informe quantidade e valor do serviço antes de associar a NF.'`.
  6. Abatido ≤ `amount` da NF menos `fc_services_invoice_used(NF, este serviço)`, senão `'Saldo insuficiente na NF. Disponível: R$ %'`.
  7. `INSERT … ON CONFLICT (ovs_id) DO UPDATE SET invoice_id`.

  `unlink`: mesmas travas, permissões e situação da visita.

  `fn_visit_service_invoice_numbers`: `STABLE SECURITY DEFINER`, `EXECUTE` só para `authenticated`. Devolve **somente** serviço e número, sem exigir a permissão de NF; nunca acrescentar prestador, valor ou saldo.

- [ ] **Step 7: Rota** `services_invoices`, `/services/invoices`, "NFs de serviço", ícone `receipt`, mesmo pai de `materials_invoices`, `ON CONFLICT DO NOTHING`. Nenhum perfil recebe a permissão automaticamente.

- [ ] **Step 8: `_DOWN.sql`.** Restaura as políticas da 20261226 e remove permissões, rota, gatilhos, funções, tabelas e coluna. Aviso no topo: apaga as NFs de serviço. Recusa rodar se houver fornecedor `service`, que passaria a aparecer como fornecedor de material.

- [ ] **Step 9: `_TESTE.sql`.** `BEGIN … ROLLBACK`, com um `RAISE EXCEPTION 'TESTE falhou: …'` por caso e usuários simulados por `request.jwt.claims`. Casos:
  1. NF de 5.000; associar serviço 7,70 × 47,49 abate 365,67 e deixa saldo 4.634,33;
  2. associar não muda `value_unit`, `discount`, `value_total` nem o total da visita; o A/D não altera o abatido;
  3. mudar a quantidade para 8,00 deixa saldo 4.620,08 sem nova associação;
  4. associar acima do saldo é recusado; aumentar a quantidade além do saldo é recusado e o serviço fica como estava; reduzir é aceito;
  5. trocar a NF do serviço devolve o saldo da primeira; serviço com valor zero não é associado;
  6. excluir o serviço (lógica e física) e cancelar a visita devolvem o saldo;
  7. custos aprovados recusam incluir, trocar e remover;
  8. NF usada não é cancelada; NF finalizada não é editada; finalizar sem PDF é recusado;
  9. NF de outra prestadora é recusada; usuário do cliente vê 0 NFs e 0 associações, mas recebe o número por `fn_visit_service_invoice_numbers`;
  10. NF de materiais recusa prestador `service`; `both` com NF de materiais não vira `service`;
  11. usuário só com NF de serviço não vê fornecedor `supplier`, mas recebe o conflito pelo CNPJ e consegue mudá-lo para `both`;
  12. NF com número `000.154` conflita com `154`.

- [ ] **Step 10:** Commit: `feat(nf-serviço): banco das NFs de serviço e tipo do fornecedor`.
- [ ] **Step 11 (com o usuário):** Aplicar a migration; depois rodar o `_TESTE.sql` (esperado: nenhum erro). Para a concorrência, em duas abas do SQL Editor: associações simultâneas de dois serviços que juntos passam do saldo; o segundo deve ser recusado. As Tasks 2 a 6 não dependem deste passo; publicar o app, sim.

### Task 2: Tipo do fornecedor

**Files:** Modify `types/index.ts`, `services/materials/suppliersService.ts`, `services/dataService.ts`, `views/Settings/Materials/Invoices/{SupplierFormModal,SuppliersList,MaterialInvoiceForm}.tsx`; Test `services/materials/invoicesService.test.ts`, `views/Settings/Materials/Invoices/supplierType.test.tsx`, `components/shell/suppliersMenu.test.tsx`.

**Interfaces — Produces:**

```ts
export type SupplierType = 'supplier' | 'service' | 'both';
// Supplier ganha: supplierType: SupplierType
// suppliersService.ts
export class SupplierTypeConflictError extends Error { constructor(public supplierId: string, public supplierName: string) }
addSupplierType(id: string, type: 'supplier' | 'service'): Promise<void>
countSupplierInvoices(id: string): Promise<number> // soma materiais e serviços não cancelados
// utils/suppliers.ts
export const SUPPLIER_TYPE_LABEL: Record<SupplierType, string> // Fornecedor, Prest. serviço, Ambos
export const acceptsType = (s: Supplier, wanted: 'supplier' | 'service'): boolean
// SupplierFormModal recebe defaultType?: SupplierType
// SuppliersList recebe context?: 'supplier' | 'service' (padrão 'supplier')
```

- [ ] **Step 1: Testes que falham**
  - `saveSupplier` grava `supplier_type`; no `23505`, com conflito retornado pela RPC, lança `SupplierTypeConflictError`; sem conflito, mantém "Já existe um fornecedor com este CNPJ/CPF.".
  - Formulário: tipo obrigatório e preenchido com `defaultType`. No conflito aparece "Sul já está cadastrado com outro tipo. Usar para ambos?"; confirmar chama `addSupplierType('3', 'service')` e `onSaved` recebe o fornecedor existente como `both`.
  - Lista: mostra o rótulo do tipo; o filtro "Prest. serviço" mostra `service` e `both`.
  - `MaterialInvoiceForm` não oferece fornecedor `service`; nota antiga cujo fornecedor já esteja selecionado continua mostrando-o.
  - `SuppliersList context="service"` abre só com a permissão `services_invoices`.
- [ ] **Step 2:** `npx jest --config jest.config.cjs supplierType invoicesService suppliersMenu` → FALHA.
- [ ] **Step 3:** Implementar. Com `context="service"`, a lista usa as permissões de `services_invoices`; editar e excluir aparecem se o usuário tem a permissão de algum tipo do cadastro. O texto do bloqueio de exclusão passa a "Existem NFs registradas para {nome}. Não é possível excluir.".
- [ ] **Step 4:** Rodar de novo → PASSA. Verificação padrão. Commit: `feat(fornecedores): tipo fornecedor, prestador de serviço ou ambos`.

### Task 3: Cálculo e serviço de dados

**Files:** Modify `types/index.ts`, `services/dataService.ts`; Create `utils/serviceInvoices.ts`, `services/servicesInvoices/servicesInvoicesService.ts`; Test ao lado de cada um.

**Interfaces — Produces:**

```ts
export interface ServiceInvoice {
  id: string; providerCompanyId: string; supplierId: string; supplierName: string;
  number: string; issuedAt: string; description: string;
  amount: number; used: number; balance: number;
  status: 'draft' | 'finalized' | 'cancelled'; filePath?: string; fileName?: string;
}
export interface ServiceInvoiceInput {
  supplierId: string; number: string; issuedAt: string; description: string; amount: number;
  file?: File; filePath?: string; fileName?: string;
}
export interface ServiceInvoiceLink {
  id: string; ovsId: string; invoiceId: string; invoiceNumber: string; supplierName: string;
}
export interface ServiceInvoiceUse { ovsId: string; visitId: string; visitMask: string; serviceDescription: string; quantity: number; unitPrice: number; amount: number; }

// utils/serviceInvoices.ts
serviceInvoiceAmount(quantity: number, unitPrice: number): number   // arredondado a 2 casas
availableBalance(invoice: ServiceInvoice, currentInvoiceId?: string, currentAmount?: number): number // se a NF já é a deste serviço, soma de volta

// servicesInvoicesService + proxies no dataService
getServiceInvoices(): Promise<ServiceInvoice[]>                    // sem canceladas; mais recentes primeiro
saveServiceInvoice(id: string | null, input: ServiceInvoiceInput): Promise<string>
finalizeServiceInvoice(id: string): Promise<void>
cancelServiceInvoice(id: string): Promise<void>
getServiceInvoiceUses(invoiceId: string): Promise<ServiceInvoiceUse[]>
getVisitServiceInvoiceLinks(visitId: string): Promise<ServiceInvoiceLink[]>
linkServiceInvoice(ovsId: string, invoiceId: string): Promise<void>
unlinkServiceInvoice(ovsId: string): Promise<void>
```

- [ ] **Step 1: Testes que falham**
  - `serviceInvoiceAmount(7.7, 47.49) = 365.67`; `(8, 47.49) = 379.92`; `(1.005, 100) = 100.5`.
  - `availableBalance` com saldo 100 e a própria NF já abatendo 700 devolve 800; com outra NF, 100.
  - `getServiceInvoices` calcula `used` e `balance` somando `amount × value_unit` dos serviços associados.
  - `saveServiceInvoice` envia o PDF antes da RPC, em `materials/invoices/7/services/<timestamp>_<nome>`; falha no envio não chama a RPC; `23505` vira "Esta NF já foi registrada para o prestador.".
  - Mensagem de erro do banco chega intacta em `linkServiceInvoice`.
- [ ] **Step 2:** `npx jest --config jest.config.cjs erviceInvoices servicesInvoicesService` → FALHA.
- [ ] **Step 3:** Implementar. Somar em centavos inteiros. `getVisitServiceInvoiceLinks` filtra por `service:orders_visits_services!inner(ov_id)`. A máscara da visita vem de `v_orders_visits`. Acrescentar as duas tabelas em `AUDITED_TABLES`.
- [ ] **Step 4:** Rodar de novo → PASSA. Verificação padrão. Commit: `feat(nf-serviço): serviço de dados e cálculo do abatimento`.

### Task 4: Tela de NFs de serviço

**Files:** Create os quatro arquivos de `views/ServicesInvoices/` e `servicesInvoices.test.tsx`; Modify `app/routes.tsx`, `App.tsx`, `views/Settings/SettingsRouter.tsx`, `components/shell/{Sidebar,BottomNav}.tsx`, `components/shell/useHomeShortcuts.ts`.

**Interfaces — Consumes:** Task 2 (`SuppliersList`, `SupplierFormModal`, `acceptsType`) e Task 3. **Produces:** tela `services-invoices`, chave de consulta `['servicesInvoices']`.

- [ ] **Step 1: Testes que falham**
  - Sem `services_invoices`: menus sem o item, e a tela mostra "Sem permissão" sem consultar dados. Com a permissão, o item aparece mesmo em empresa com compra autorizada.
  - A lista mostra Valor, Abatido e Saldo, e navega por mês de emissão.
  - O formulário lista só `service` e `both`; "Cadastrar novo prestador" abre com tipo Prest. serviço.
  - Finalizar sem PDF mostra "Anexe o PDF da NF para finalizar." e não chama o serviço. Se a finalização falhar depois de salvar, tentar de novo usa o mesmo id.
  - Finalizada não mostra Editar; com `used > 0` não mostra Excluir.
  - O detalhe lista os usos com visita, serviço, `7,7 × R$ 47,49` e `R$ 365,67`.
- [ ] **Step 2:** `npm run test:ui -- servicesInvoices` → FALHA.
- [ ] **Step 3:** Implementar seguindo `MaterialInvoiceForm`, `MaterialInvoicesList` e `MaterialInvoiceDetailsModal`, sem itens, almoxarifado nem série. Reusar `format.ts`, `InvoiceAttachmentButton`, `monthLabel` e `shiftMonth`. Rótulos de situação próprios: Rascunho, Finalizada. Confirmação ao finalizar: "Depois de finalizada, a NF não poderá ser editada.". `material-suppliers` é o modelo de registro da tela no `App.tsx`, inclusive título e botão voltar.
- [ ] **Step 4:** Rodar de novo → PASSA. Verificação padrão. Commit: `feat(nf-serviço): tela de NFs de serviço e prestadores`.

### Task 5: Associação no serviço da visita

**Files:** Create `components/ordersVisits/ordersVisitsCosts/VisitServiceInvoice.tsx` e `VisitServiceInvoice.test.tsx`; Modify `views/OrderVisit/OrderVisitService/OrderVisitServicesList.tsx` (+ teste), `views/OrderVisit/OrderVisitScreen.tsx`.

**Interfaces — Consumes:** Task 3. **Produces:**

```ts
interface VisitServiceInvoiceProps {
  service: OrderVisitService; link?: ServiceInvoiceLink;
  providerCompanyId?: string; canLink: boolean; isOnline: boolean; onChanged(): void;
}
```

`OrderVisitServicesList` ganha `providerCompanyId?: string` e `isOnline?: boolean` (padrão `true`), passados pela `OrderVisitScreen` (`visit.providerCompanyId`, `isConnected`). Ela carrega as associações uma vez por visita: chave `['visitServiceInvoiceLinks', visitId]`, habilitada só com `canView('services_invoices')` e online.

- [ ] **Step 1: Testes que falham**
  - Sem a permissão: nada de NF na tela, e `getVisitServiceInvoiceLinks` não é chamado.
  - Com permissão e sem NF: campo "NF de serviço" no lugar das observações. Escolher a 154 chama `linkServiceInvoice('4', '154')` e **não** chama `updateOrderVisitService`. Nenhum campo de valor é pedido.
  - Associada: mostra "NF 154 · Prestador X" e "Abatido R$ 365,67" para 7,70 × 47,49. Mudar a quantidade para 8 atualiza para R$ 379,92.
  - Só são oferecidas NFs finalizadas da prestadora da OS; a que não tem saldo suficiente aparece desabilitada com "saldo insuficiente".
  - Erro "Saldo insuficiente…" do banco ao escolher: mostra a mensagem e recarrega as NFs.
  - Aumento recusado pelo banco em `updateOrderVisitService`: mostra a mensagem do banco, não a genérica, e recarrega os valores anteriores.
  - Remover pede confirmação e chama `unlinkServiceInvoice`.
  - `costsApproved`: NF visível, sem trocar nem remover.
  - Offline: "Associar NF exige conexão.". Serviço com id não numérico: sem botão.
  - Falha ao carregar as associações não impede a lista de serviços.
  - O campo "Observações (NF, prestador)" não existe mais. Serviço com `comments: 'NF 1'` mostra "NF 1" só para leitura, mesmo sem a permissão de NF; sem `comments`, nada aparece. Substitui o bloco de testes "observações" da lista.
- [ ] **Step 2:** `npm run test:ui -- VisitServiceInvoice OrderVisitServicesList` → FALHA.
- [ ] **Step 3:** Implementar. `canLink` = `isEditable && canEditCosts && canView('services_invoices')`. O componente ocupa o lugar do `CostCommentsField` no cartão do serviço; `saveComments` e o import saem da lista. `comments` preenchido aparece como texto, com o rótulo "Observação anterior". `CostCommentsField` continua em uso nos materiais, e `updateOrderVisitService` continua aceitando `comments` (fila offline de versões anteriores). Com edição do serviço ainda não gravada, o seletor fica desabilitado até salvar, para o banco calcular sobre o valor certo. Conferir em `services/offline` que a recusa do gatilho em `updateOrderVisitService` vira conflito visível, e cobrir com teste. Depois de associar, trocar, remover, editar ou excluir um serviço, invalidar `['visitServiceInvoiceLinks']` e `['servicesInvoices']`. Os testes existentes da lista passam a renderizar com `QueryClientProvider`.
- [ ] **Step 4:** Rodar de novo → PASSA. Verificação padrão. Commit: `feat(visitas): associa NF de serviço ao serviço da visita`.

### Task 6: Número da NF no relatório PDF

**Files:** Modify `services/servicesInvoices/servicesInvoicesService.ts` (+ teste), `services/dataService.ts`, `components/reports/{VisitReportPDFButton,BatchVisitReportPDFButton,VisitReportDocument}.tsx`; Test `components/reports/VisitReportServiceInvoice.test.tsx`.

**Interfaces — Produces:** `getVisitServiceInvoiceNumbers(visitId: string): Promise<Record<string, string>>` (id do serviço → número) e `invoiceNumber?: string` nos serviços do `VisitReportDocument`.

- [ ] **Step 1: Testes que falham**
  - O serviço de dados chama `fn_visit_service_invoice_numbers` e devolve `{ '4': '154' }`.
  - PDF individual e em lote: serviço 4 recebe `invoiceNumber: '154'`; serviço sem NF não recebe. No lote, cada visita recebe os próprios números.
  - O documento mostra "NF 154" abaixo da descrição, e também a observação antiga quando existir; não mostra prestador nem saldo.
  - Falha na leitura (ex.: offline): o relatório sai, sem o número.
- [ ] **Step 2:** `npm run test:ui -- VisitReportServiceInvoice` → FALHA.
- [ ] **Step 3:** Implementar. Ler junto das demais consultas, com `.catch(() => ({}))`, como o chat. Exibir com `styles.tdNote`, antes de `s.comments`.
- [ ] **Step 4:** Rodar de novo → PASSA. Verificação padrão. Commit: `feat(relatório): número da NF de serviço no PDF da visita`.

### Task 7: Conferência final (com o usuário)

- [ ] **Step 1:** Depois da migration, conceder "NFs de serviço" a um perfil de teste.
- [ ] **Step 2:** No app: cadastrar prestador, NF de R$ 5.000,00 com PDF e finalizar. Associar a um serviço de 7,70 × 47,49. Conferir saldo 4.634,33 e total da visita igual ao de antes.
- [ ] **Step 3:** Remover o serviço e conferir saldo 5.000,00. Entrar com um usuário do cliente e conferir que nada de NF aparece no app e que o PDF da visita mostra só o número.
