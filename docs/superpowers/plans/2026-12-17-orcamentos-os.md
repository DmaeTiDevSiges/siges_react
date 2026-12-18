# Orçamentos vinculados à OS — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aba "Orçamentos" na OS, com valor inicial travado no envio, valor final registrado na aprovação, diferença por orçamento e no total, e vários documentos anexos.

**Architecture:** Duas tabelas novas. O app só grava rascunho (privilégio por coluna + RLS); enviar, aprovar e rejeitar passam por funções `SECURITY DEFINER`. Arquivos no R2 pelo worker `r2-files`, que passa a recusar exclusão e sobrescrita nesse caminho. Serviço próprio exposto pelo `dataService`, e seção própria de tela encaixada na `OrderRequestView`.

**Tech Stack:** React 19, TypeScript, TanStack Query, Supabase/Postgres, Cloudflare Worker/R2, Jest + Testing Library.

**Spec:** [2026-12-17-orcamentos-os-design.md](../specs/2026-12-17-orcamentos-os-design.md)

## Global Constraints

- Responder, comentar e escrever textos de tela em pt-BR. Imports relativos no app.
- Nenhuma query no `dataService`: só proxy `nome: (...args: Parameters<typeof svc.nome>): ReturnType<typeof svc.nome> => svc.nome(...args)`.
- Leitura com `useQuery`, chave `['order-budgets', orderId]`. Não alterar `networkMode`.
- Datas com `formatDateInBrazil`; no SQL, `timezone('America/Sao_Paulo', now())`.
- Exclusão é lógica, com `ConfirmDeleteModal`.
- Empresa do orçamento = empresa do usuário criador, definida pelo banco, somente leitura na tela.
- Situações: `draft`, `waiting`, `approved`, `rejected`. Aprovado e Rejeitado são definitivos.
- Total da OS soma somente aprovados. Diferença = final − inicial; percentual sobre o inicial.
- Aprova: gestor do contrato da OS (`contracts_managers.role = 'manager'`, não excluído) ou `is_admin_super`.
- Anexos: PDF, JPG, PNG, Word e Excel, até `getMaxUploadBytes()`, só incluídos ou excluídos em rascunho.
- Migrations e worker são publicados **pelo usuário** ou com a confirmação dele, um passo por vez.
- Verificação antes de cada commit: `npx tsc --noEmit && npm test && npm run lint:eslint`.

## Decisões deste plano

- A empresa do criador não pode ser trocada nem por `is_admin_super`: ele aprova e vê tudo, mas só edita rascunho da própria empresa.
- Total final zero não é aprovação: a função recusa e orienta a rejeitar.
- A regra "só em OS" fica na tela (a aba só existe na tela da OS). O banco não a impõe, porque há OS antigas sem SS de origem e `parent_id` não as distingue.
- O `OrderRequestView` ganha só a aba e uma linha de conteúdo.

## Review Focus

1. Falha no envio do 2º de 3 anexos: o rascunho e o 1º arquivo permanecem, e salvar de novo envia só os que faltam, sem duplicar o orçamento. (Task 5)
2. Dois gestores decidem ao mesmo tempo, ou a tela está desatualizada: a segunda decisão falha com mensagem clara e a lista é recarregada. (Tasks 1 e 6)
3. Valor com centavos alterado e devolvido ao original (`0,1 + 0,2`): não deve exigir justificativa. (Tasks 3 e 6)
4. Anexo incluído enquanto outro usuário envia o orçamento para análise: o banco recusa. (Task 1)
5. Falha ao carregar os gestores do contrato: os orçamentos continuam visíveis, só sem os botões de decisão. (Task 5)

## Mapa de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `dev/supabase/migrations/20261255_orders_budgets.sql`, `_DOWN.sql`, `_TESTE.sql` | tabelas, regras, funções, rota e roteiro de teste |
| `workers/r2-files/src/index.ts` (+ teste) | anexos de orçamento imutáveis |
| `types/index.ts` | tipos |
| `utils/orderBudgets.ts` (+ teste) | diferença, totais, validações |
| `utils/storedDocument.ts` (+ teste) | abrir e baixar arquivo do R2, extraído de `UnitDocumentsSection` |
| `services/orders/orderBudgetsService.ts` (+ teste), `services/dataService.ts` | acesso a dados |
| `components/orderBudgets/OrderBudgetsSection.tsx` (+ teste) | aba: totais, lista e ações |
| `components/orderBudgets/OrderBudgetCard.tsx` | cartão de um orçamento |
| `components/orderBudgets/OrderBudgetFormModal.tsx` (+ teste) | rascunho e anexos |
| `components/orderBudgets/OrderBudgetDecisionModal.tsx` (+ teste) | aprovar e rejeitar |
| `views/OrderRequest/OrderRequestView.tsx` | encaixe da aba |

---

### Task 0: Branch isolada

- [ ] **Step 1:** A árvore atual tem alterações pendentes de outro assunto. Criar uma worktree a partir de `main` com a skill `superpowers:using-git-worktrees`, branch `feat/orcamentos-os`.
- [ ] **Step 2:** Copiar a spec e este plano para a worktree e commitar por caminho: `docs(orçamentos): design e plano dos orçamentos da OS`.
- [ ] **Step 3:** Rodar `npx tsc --noEmit && npm test && npm run lint:eslint`. Esperado: passa. Se falhar, registrar a falha prévia antes de seguir.

### Task 1: Banco

**Files:** Create `dev/supabase/migrations/20261255_orders_budgets.sql`, `20261255_orders_budgets_DOWN.sql`, `20261255_orders_budgets_TESTE.sql`.

**Interfaces — Produces:**
- `orders_budgets`, `orders_budgets_documents`, rota `orders_budgets`.
- `fn_order_budget_submit(p_budget_id bigint) RETURNS void`
- `fn_order_budget_approve(p_budget_id bigint, p_services numeric, p_materials numeric, p_vehicles numeric, p_comments text) RETURNS void`
- `fn_order_budget_reject(p_budget_id bigint, p_comments text) RETURNS void`

Modelo de estilo: `20261211_create_units_documents.sql` (pré-requisitos, `BEGIN/COMMIT`, `REVOKE/GRANT`, `setval` de `cfg_routes`, `NOTIFY pgrst`). Idempotente.

- [ ] **Step 1:** Conferir no banco vivo, pelo `supabase-ro`, as colunas de `orders` (`id`, `contract_id`, `is_deleted`), `contracts` (`id`, `client_company_id`), `contracts_managers` (`contract_id`, `manager_id`, `role`, `is_deleted`), `users` (`id`, `uuid`, `company_id`, `is_admin_super`, `name_short`), `cfg_companies` (`id`, `description`) e se 20261255 ainda está livre. Sem o MCP ou o túnel, entregar ao usuário um `SELECT` em `information_schema.columns` para ele rodar.

- [ ] **Step 2: Tabelas**

```sql
CREATE TABLE IF NOT EXISTS public.orders_budgets (
    id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id          bigint NOT NULL REFERENCES public.orders (id),
    company_id        bigint NOT NULL REFERENCES public.cfg_companies (id),
    description       varchar(200) NOT NULL CHECK (btrim(description) <> ''),
    number            varchar(60),
    budget_date       date NOT NULL,
    expires_at        date,
    notes             text,
    status            text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','waiting','approved','rejected')),
    initial_services  numeric(14,2) NOT NULL DEFAULT 0 CHECK (initial_services >= 0),
    initial_materials numeric(14,2) NOT NULL DEFAULT 0 CHECK (initial_materials >= 0),
    initial_vehicles  numeric(14,2) NOT NULL DEFAULT 0 CHECK (initial_vehicles >= 0),
    initial_total     numeric(14,2) GENERATED ALWAYS AS (initial_services + initial_materials + initial_vehicles) STORED,
    final_services    numeric(14,2) CHECK (final_services >= 0),
    final_materials   numeric(14,2) CHECK (final_materials >= 0),
    final_vehicles    numeric(14,2) CHECK (final_vehicles >= 0),
    final_total       numeric(14,2) GENERATED ALWAYS AS (final_services + final_materials + final_vehicles) STORED,
    decision_comments text,
    submitted_at timestamp, submitted_user_id bigint REFERENCES public.users (id),
    decided_at   timestamp, decided_user_id   bigint REFERENCES public.users (id),
    created_at   timestamp NOT NULL DEFAULT timezone('America/Sao_Paulo', now()),
    created_user_id bigint REFERENCES public.users (id),
    updated_at   timestamp, updated_user_id   bigint REFERENCES public.users (id),
    is_deleted   boolean NOT NULL DEFAULT false,
    deleted_at   timestamp, deleted_user_id   bigint REFERENCES public.users (id),
    CONSTRAINT orders_budgets_expires_check CHECK (expires_at IS NULL OR expires_at >= budget_date),
    CONSTRAINT orders_budgets_approved_check CHECK ((status = 'approved') = (final_total IS NOT NULL))
);
```

`orders_budgets_documents`: `id`, `budget_id` (FK), `title varchar(200)` não vazio, `file_path`, `file_name` (`CHECK (file_name !~ '/')`), `original_file_name`, `file_size_bytes > 0`, `created_at/created_user_id`, `is_deleted`, `deleted_at/deleted_user_id`. Índices parciais (`is_deleted = false`) em `order_id` e em `budget_id`.

- [ ] **Step 3: Funções auxiliares** (`STABLE SECURITY DEFINER SET search_path = public, pg_temp`; `EXECUTE` só para `authenticated` e `service_role`)
  - `fc_order_budget_user() RETURNS TABLE (user_id bigint, company_id bigint, is_super boolean)`: usuário de `auth.uid()`, `LIMIT 1`.
  - `fc_order_budget_can_decide(p_order_id bigint) RETURNS boolean`: super, ou gestor `lower(role) = 'manager'` não excluído do contrato atual da OS.
  - `fc_order_budget_can_read(p_order_id bigint, p_company_id bigint, p_status text) RETURNS boolean`: permissão `view` **e** (super, ou mesma empresa, ou `p_status <> 'draft'` e (empresa cliente do contrato ou gestor do contrato, em qualquer papel)).

- [ ] **Step 4: Gatilhos** (`SECURITY DEFINER`; sem `auth.uid()`, retornam `NEW`)
  - Orçamento, INSERT: sem empresa → `RAISE 'Seu usuário não tem empresa cadastrada.'`; OS inexistente ou excluída → `'OS não encontrada.'`. Define `company_id`, autoria e `status = 'draft'`.
  - Orçamento, UPDATE: mudar `is_deleted` exige `delete`; mudar descrição, número, datas, observação ou valores iniciais exige `edit`. Preenche autoria de alteração e exclusão.
  - Documento, INSERT e UPDATE: trava o orçamento com `SELECT ... FOR UPDATE` e exige `status = 'draft'`, `is_deleted = false` e mesma empresa do usuário; senão `'O orçamento não está mais em rascunho.'`. No INSERT, sobrescreve `file_path` com `companies/<company_id>/orders/<order_id>/budgets/<budget_id>`.

- [ ] **Step 5: Privilégios e RLS.** `REVOKE ALL` e depois, para `authenticated`:

```sql
GRANT SELECT ON public.orders_budgets, public.orders_budgets_documents TO authenticated;
GRANT INSERT (order_id, description, number, budget_date, expires_at, notes,
              initial_services, initial_materials, initial_vehicles)
   ON public.orders_budgets TO authenticated;
GRANT UPDATE (description, number, budget_date, expires_at, notes,
              initial_services, initial_materials, initial_vehicles, is_deleted)
   ON public.orders_budgets TO authenticated;
GRANT INSERT (budget_id, title, file_path, file_name, original_file_name, file_size_bytes)
   ON public.orders_budgets_documents TO authenticated;
GRANT UPDATE (is_deleted) ON public.orders_budgets_documents TO authenticated;
```

  Assim `status`, `final_*`, `company_id` e autoria são inalcançáveis pela API.
  - SELECT de orçamento: `fc_order_budget_can_read(order_id, company_id, status)`. **Não** filtrar `is_deleted` na política: a exclusão lógica falharia, pois a linha nova precisa continuar visível. O filtro fica no serviço.
  - INSERT: permissão `create`. UPDATE: `USING` e `WITH CHECK` com `status = 'draft'`, empresa do usuário e (`edit` ou `delete`).
  - Documentos: SELECT se o orçamento é visível (`EXISTS` em `orders_budgets`, que já aplica a RLS); INSERT e UPDATE com `create` ou `edit`, com o resto a cargo do gatilho.

- [ ] **Step 6: Funções de passagem** (`SECURITY DEFINER`, `REVOKE` de `PUBLIC` e `anon`). Todas: `SELECT ... FOR UPDATE` na linha não excluída e conferem permissão antes da situação. Quem não pode ver recebe `'Orçamento não encontrado.'`.
  - `submit`: mesma empresa e `edit`; situação `draft`, senão `'Este orçamento já foi enviado.'`; `initial_total > 0`, senão `'Informe ao menos um valor.'`.
  - `approve`: `fc_order_budget_can_decide` e `view`, senão `'Sem permissão para decidir este orçamento.'`; situação `waiting`, senão `'Este orçamento já foi decidido.'`; parâmetros não nulos e ≥ 0, arredondados a 2 casas; total > 0, senão `'O valor final deve ser maior que zero. Para recusar, use Rejeitar.'`; se qualquer categoria mudou, comentário obrigatório, senão `'Justifique a diferença entre o valor inicial e o final.'`.
  - `reject`: mesmas permissões e situação; comentário obrigatório, senão `'Informe o motivo da rejeição.'`. Finais ficam nulos.

- [ ] **Step 7: Rota.** `('orders_budgets', '/orders/budgets', 'Orçamentos da OS', 'request_quote', <id de 'orders'>, 32, true) ON CONFLICT (route_key) DO NOTHING`. Nenhum perfil recebe a permissão automaticamente.

- [ ] **Step 8: `_DOWN.sql`.** Remove permissões dos perfis para a rota, a rota, as tabelas e as funções. Aviso no topo: apaga os orçamentos cadastrados.

- [ ] **Step 9: `_TESTE.sql`.** `BEGIN … ROLLBACK`, um `RAISE EXCEPTION 'TESTE falhou: …'` por caso. Simula usuários com `set_config('request.jwt.claims', json_build_object('sub', <uuid>, 'role','authenticated')::text, true)` e `SET LOCAL ROLE authenticated`. Usa usuários e OS reais e concede permissões dentro da transação. Casos:
  1. criador sem empresa não insere;
  2. `company_id` gravado é o do criador;
  3. UPDATE direto de `status` ou `final_total` dá `42501`;
  4. envio com total zero é recusado;
  5. após o envio, UPDATE de valor afeta 0 linhas e anexo novo é recusado;
  6. outra prestadora vê 0 linhas; cliente do contrato vê o enviado e não vê o rascunho;
  7. gestor `viewer` não aprova;
  8. aprovar com diferença e sem justificativa é recusado; com justificativa grava inicial 10.000 e final 8.500;
  9. segunda decisão é recusada com `'Este orçamento já foi decidido.'`;
  10. exclusão lógica de rascunho funciona e a de enviado afeta 0 linhas.

- [ ] **Step 10:** Commit: `feat(orçamentos): banco dos orçamentos da OS`.
- [ ] **Step 11 (com o usuário):** Um passo por vez: aplicar a migration, colar o `_TESTE.sql` (esperado: nenhum erro) e conferir. Só seguir para a Task 7 depois disso; as Tasks 2 a 6 não dependem.

### Task 2: Worker `r2-files`

**Files:** Modify `workers/r2-files/src/index.ts`; Test `workers/r2-files/src/index.test.ts`.

**Interfaces — Produces:** caminho `companies/<n>/orders/<n>/budgets/<n>/<arquivo>` imutável.

- [ ] **Step 1: Teste.** Parametrizar o bloco "documentos de unidade" com `describe.each` para também rodar com `companies/1/orders/9/budgets/4/a.pdf`: DELETE → 403, PUT sobre existente → 409, PUT novo → 200, cópia por cima → 409. Acrescentar: `companies/1/orders/9/foto.jpg` continua apagável (200).
- [ ] **Step 2:** `npx jest --config jest.config.cjs workers/r2-files` → FALHA nos casos do orçamento.
- [ ] **Step 3:** Renomear `isUnitDocumentKey` para `isImmutableDocumentKey(key: string): boolean`, cobrindo os dois padrões. Mensagem do 403: `'Este documento não pode ser apagado'`. Atualizar o comentário de regras no topo.
- [ ] **Step 4:** Rodar de novo → PASSA. Commit: `feat(r2-files): protege anexos de orçamento`.
- [ ] **Step 5 (com o usuário):** `npx wrangler deploy -c workers/r2-files/wrangler.toml`.

### Task 3: Tipos e cálculos

**Files:** Modify `types/index.ts`; Create `utils/orderBudgets.ts`; Test `utils/orderBudgets.test.ts`.

**Interfaces — Produces:**

```ts
// types/index.ts
export type OrderBudgetStatus = 'draft' | 'waiting' | 'approved' | 'rejected';
export interface OrderBudgetValues { services: number; materials: number; vehicles: number }
export interface OrderBudgetFields {
  description: string; number: string; budgetDate: string; expiresAt: string | null;
  notes: string; initial: OrderBudgetValues;
}
export interface OrderBudgetDocument {
  id: string; title: string; filePath: string; fileName: string; originalFileName: string; fileSizeBytes: number;
}
export interface OrderBudget extends OrderBudgetFields {
  id: string; orderId: string; companyId: string; companyDescription: string;
  status: OrderBudgetStatus; final: OrderBudgetValues | null; decisionComments: string;
  submittedAt?: string; submittedBy?: string; decidedAt?: string; decidedBy?: string;
  documents: OrderBudgetDocument[];
}

// utils/orderBudgets.ts
export const budgetTotal: (v: OrderBudgetValues) => number;                 // 2 casas
export const budgetDifference: (initial: number, final: number) => { value: number; percent: number | null };
export const valuesChanged: (a: OrderBudgetValues, b: OrderBudgetValues) => boolean; // compara em centavos
export const summarizeBudgets: (list: OrderBudget[]) => {
  approved: { count: number; initial: number; final: number }; waiting: { count: number; total: number };
};
export const validateBudgetFile: (file: { name: string; size: number }, maxBytes: number | null) => string | null;
export const validateBudgetFields: (f: OrderBudgetFields) => string | null;
export const formatDifference: (d: { value: number; percent: number | null }) => string;
```

- [ ] **Step 1: Testes**

```ts
expect(budgetDifference(10000, 8500)).toEqual({ value: -1500, percent: -15 });
expect(budgetDifference(0, 200)).toEqual({ value: 200, percent: null });
expect(budgetTotal({ services: 0.1, materials: 0.2, vehicles: 0 })).toBe(0.3);
expect(valuesChanged({ services: 0.1 + 0.2, materials: 0, vehicles: 0 }, { services: 0.3, materials: 0, vehicles: 0 })).toBe(false);
expect(valuesChanged({ services: 1, materials: 2, vehicles: 0 }, { services: 2, materials: 1, vehicles: 0 })).toBe(true);
```

  - `summarizeBudgets` com dois aprovados (10000→8500 e 2000→2300), um `waiting` de 2300, um rascunho e um rejeitado: `approved = { count: 2, initial: 12000, final: 10800 }`, `waiting = { count: 1, total: 2300 }`.
  - `validateBudgetFile`: aceita `a.PDF`, `.jpg`, `.jpeg`, `.png`, `.doc`, `.docx`, `.xls`, `.xlsx`; `a.html` → `'Envie PDF, imagem (JPG ou PNG), Word ou Excel.'`; vazio → `'O arquivo está vazio.'`; 30 MB com limite de 25 MB → mensagem com os dois tamanhos, usando `formatFileSize`.
  - `validateBudgetFields`: sem descrição ou data → `'Preencha a descrição e a data.'`; validade anterior → `'A validade não pode ser anterior à data.'`. Total zero é permitido no rascunho.
  - `formatDifference`: normalizar os espaços do `Intl` e conferir `-R$ 1.500,00 (-15,0%)`; sem percentual, só o valor.

- [ ] **Step 2:** `npx jest --config jest.config.cjs utils/orderBudgets` → FALHA (módulo inexistente).
- [ ] **Step 3:** Implementar. Comparar e somar em centavos (`Math.round(v * 100)`); moeda com `formatCurrency`.
- [ ] **Step 4:** Rodar → PASSA. Commit: `feat(orçamentos): tipos e cálculo da diferença`.

### Task 4: Serviço

**Files:** Create `services/orders/orderBudgetsService.ts`; Modify `services/dataService.ts`; Test `services/orders/orderBudgetsService.test.ts`.

**Interfaces — Consumes:** tipos da Task 3, RPCs da Task 1, `r2Service.uploadFile(file, path, onProgress)`.

**Produces** (todos também no `dataService`):

```ts
getOrderBudgets(orderId: string): Promise<OrderBudget[]>
createOrderBudget(orderId: string, fields: OrderBudgetFields): Promise<{ id: string; orderId: string; companyId: string }>
updateOrderBudget(id: string, fields: OrderBudgetFields): Promise<void>
deleteOrderBudget(id: string): Promise<void>
uploadOrderBudgetDocument(budget: { id: string; orderId: string; companyId: string }, file: File, onProgress?: (p: number) => void): Promise<void>
deleteOrderBudgetDocument(id: string): Promise<void>
submitOrderBudget(id: string): Promise<void>
approveOrderBudget(id: string, final: OrderBudgetValues, comments: string): Promise<void>
rejectOrderBudget(id: string, comments: string): Promise<void>
```

- [ ] **Step 1: Testes**, no molde de `unitDocumentsService.test.ts` (mocks de `supabase.from`, `supabase.rpc` e `r2Service`):
  - leitura filtra `order_id` e `is_deleted = false`, ordena por `id` decrescente, mapeia `final: null` quando não aprovado, converte numéricos em texto (`"8500.00"` → `8500`) e descarta documentos excluídos;
  - criação envia só as colunas concedidas, sem `company_id` nem `status`, com textos aparados e vazios como `null`;
  - atualização e exclusões que não casam linha → `'Nada foi alterado: o orçamento já foi enviado ou você não tem permissão.'`;
  - envio de anexo usa `^companies/3/orders/9/budgets/4/\d+-[a-z0-9]{6}\.xlsx$`, com extensão em minúsculas, título de `titleFromFileName` e sem insert se o upload falhar;
  - aprovar chama `rpc('fn_order_budget_approve', { p_budget_id: 4, p_services: 6000, p_materials: 2500, p_vehicles: 0, p_comments: 'desconto' })`; erro da RPC sobe com a mensagem do banco.
- [ ] **Step 2:** Rodar → FALHA.
- [ ] **Step 3:** Implementar. Select com FKs explícitas: `*, cfg_companies(description), submitted:users!orders_budgets_submitted_user_id_fkey(name_short), decided:users!orders_budgets_decided_user_id_fkey(name_short), orders_budgets_documents(*)`. Acrescentar os proxies no `dataService`.
- [ ] **Step 4:** Rodar o teste e `services/dataService.delegation.test.tsx` → PASSA. Commit: `feat(orçamentos): serviço`.

### Task 5: Aba, cartão e formulário

**Files:** Create `utils/storedDocument.ts` (+ teste), `components/orderBudgets/OrderBudgetsSection.tsx` (+ teste), `OrderBudgetCard.tsx`, `OrderBudgetFormModal.tsx` (+ teste); Modify `components/units/UnitDocumentsSection.tsx`.

**Interfaces — Consumes:** Tasks 3 e 4; `dataService.getContractManagers(contractId)`.

**Produces:**

```ts
// utils/storedDocument.ts
type StoredDocument = { filePath: string; fileName: string; originalFileName: string };
export const openStoredDocument: (doc: StoredDocument) => Promise<void>;
export const saveStoredDocument: (doc: StoredDocument) => Promise<void>;
// componentes
OrderBudgetsSection: React.FC<{ order: Order; currentUser: User | null }>
OrderBudgetCard: React.FC<{ budget: OrderBudget; canManage: boolean; canRemove: boolean; canDecide: boolean;
  onEdit(): void; onDelete(): void; onSubmit(): void; onApprove(): void; onReject(): void }>
OrderBudgetFormModal: React.FC<{ orderId: string; companyName: string; budget?: OrderBudget; onClose(): void; onSaved(): void }>
```

- [ ] **Step 1: `storedDocument`.** Teste: PDF, JPG e PNG abrem em aba com o tipo MIME da extensão; Word e Excel são baixados sem abrir aba; erro fecha a aba e mostra `'Não foi possível abrir o documento.'`. Mover para lá `download`, `saveToDevice`, `canOpenTab` e `openDocument`, e usá-los em `UnitDocumentsSection`. O teste existente dela deve continuar passando sem alteração.

- [ ] **Step 2: Testes da aba**
  - sem internet: `'Os orçamentos exigem conexão com a internet.'`, sem consulta;
  - vazio: `'Nenhum orçamento nesta OS.'`; erro: mensagem com "Tentar de novo";
  - resumo com os números da Task 3 e linha "Em análise" separada;
  - cartão aprovado mostra inicial, final, diferença e justificativa; em análise, a coluna Final mostra `—`; rejeitado mostra o motivo;
  - "Novo orçamento" só com `create`; usuário sem `companyId` vê o botão desabilitado e `'Seu usuário não tem empresa cadastrada.'`;
  - Editar e Enviar só em rascunho da própria empresa com `edit`; Excluir, com `delete`;
  - Aprovar e Rejeitar só em `waiting`, para gestor `manager` ou `isAdminSuper`; `viewer` não vê;
  - falha em `getContractManagers`: a lista aparece, sem botões de decisão;
  - enviar pede confirmação com `'Depois do envio, os valores e os documentos não podem mais ser alterados.'`; erro do banco aparece no toast e a lista é recarregada.

- [ ] **Step 3: Testes do formulário**
  - empresa aparece como texto, sem campo; data vem com `getBrazilDateInputValue()`;
  - seleção de vários arquivos (`multiple`); inválido é recusado pelo nome, e os válidos ficam na lista;
  - novo com 3 arquivos: cria uma vez e envia os 3;
  - falha no 2º arquivo: `createOrderBudget` chamado 1 vez; o modal fica aberto com os 2 restantes e a mensagem `'O orçamento foi salvo, mas faltou enviar: <nome>.'`; salvar de novo chama `updateOrderBudget` e envia só os 2. Fechar nesse ponto chama `onSaved`, para a lista mostrar o rascunho;
  - na edição, remover anexo existente pede confirmação e chama `deleteOrderBudgetDocument`;
  - durante o envio o modal não fecha (`closeOnBackdrop={false}` e `onClose` inerte).

- [ ] **Step 4:** Rodar `npx jest --config jest.config.cjs components/orderBudgets utils/storedDocument` → FALHA.
- [ ] **Step 5:** Implementar com `Modal`, `Input`, `CurrencyInput`, `Textarea`, `Button`, `StatusBadge` e `ConfirmDeleteModal`, conforme o esboço da seção 6 da spec. Gestores em `useQuery` com chave `['contract-managers', contractId]`, habilitada só com contrato e internet. Envio dos arquivos em sequência. A tabela de valores precisa caber em 360 px: usar `grid` com `tabular-nums`.
- [ ] **Step 6:** Rodar → PASSA, inclusive `components/units`. Commit: `feat(orçamentos): aba, cartão e formulário`.

### Task 6: Aprovar e rejeitar

**Files:** Create `components/orderBudgets/OrderBudgetDecisionModal.tsx` (+ teste); Modify `OrderBudgetsSection.tsx` (+ teste).

**Interfaces — Produces:** `OrderBudgetDecisionModal: React.FC<{ budget: OrderBudget; mode: 'approve' | 'reject'; onClose(): void; onDecided(): void }>`.

- [ ] **Step 1: Testes**
  - aprovação abre com os finais iguais aos iniciais e aprova sem justificativa;
  - mudar serviços de 7.000 para 6.000 mostra a diferença recalculada e torna a justificativa obrigatória: `'Justifique a diferença entre o valor inicial e o final.'`, sem chamada ao serviço;
  - alterar e voltar ao valor original não exige justificativa;
  - total zero: `'O valor final deve ser maior que zero. Para recusar, use Rejeitar.'`;
  - rejeição exige `'Informe o motivo da rejeição.'`;
  - erro `'Este orçamento já foi decidido.'` aparece no toast e chama `onDecided`, que fecha e recarrega; em outro erro o modal fica aberto com o que foi digitado;
  - clique duplo em confirmar chama o serviço uma vez.
- [ ] **Step 2:** Rodar → FALHA.
- [ ] **Step 3:** Implementar e ligar aos botões da seção.
- [ ] **Step 4:** Rodar `components/orderBudgets` → PASSA. Commit: `feat(orçamentos): aprovação com valor final e rejeição`.

### Task 7: Encaixe na OS e conferência

**Files:** Modify `views/OrderRequest/OrderRequestView.tsx`; Create `views/OrderRequest/orderBudgetsTab.test.tsx`.

- [ ] **Step 1: Teste.** Com `canView('orders_budgets')` a aba "Orçamentos" aparece depois de "Visitas" e mostra a seção; sem a permissão, não aparece, e `activeTab="Orçamentos"` vindo de fora não renderiza a seção. Mockar `OrderBudgetsSection` e os filhos pesados (mapa, relatórios).
- [ ] **Step 2:** Rodar → FALHA.
- [ ] **Step 3:** Incluir a aba em `tabs` conforme a permissão e renderizar `<OrderBudgetsSection order={order} currentUser={currentUser} />`.
- [ ] **Step 4:** `npx tsc --noEmit && npm test && npm run lint:eslint && npm run build` → PASSA. Não commitar `public/app_version.txt` se o build o alterar.
- [ ] **Step 5:** Commit: `feat(orçamentos): aba na tela da OS`.
- [ ] **Step 6 (com o usuário, depois da migration e do worker):** conceder `orders_budgets` aos perfis e testar em uma OS:
  1. prestadora cria orçamento de 10.000 (7.000 + 3.000) com PDF e planilha, e envia;
  2. gestor do contrato aprova por 8.500 com justificativa: a aba mostra −1.500,00 (−15,0%);
  3. usuário de outra prestadora não vê o orçamento;
  4. abrir e baixar anexos na web e no Android.

## Ordem de publicação

Migration → worker → permissões nos perfis → app (botão Deploy no Easypanel). Sem a permissão, a aba não aparece, então o app pode ser publicado antes de liberar os perfis.
