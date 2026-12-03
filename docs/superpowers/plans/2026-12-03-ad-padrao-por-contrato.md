# A/D padrão por contrato — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cada contrato define o A/D de serviços, materiais e Km rodado; o lançamento na visita sugere esse valor, editável até a visita ser arquivada.

**Architecture:** Três colunas em `contracts`; gatilhos mantêm `contracts_services.discount` espelhado e bloqueiam alteração de `discount` em visita arquivada. O app lê o padrão por um método próprio (`getContractAdFactors`), pede confirmação numa janela comum e envia o A/D dentro do objeto `options` dos métodos de inclusão (sem mudar a posição dos argumentos já gravados na fila offline).

**Tech Stack:** React 19 + TypeScript, Supabase (Postgres), Jest + Testing Library, camada offline em `services/offline/`.

**Spec:** `docs/superpowers/specs/2026-12-03-ad-padrao-por-contrato-design.md` (leia também `AGENTS.md` e `docs/agents/`).

## Global Constraints

- Responder, comentar código e escrever textos de tela em português (pt-BR).
- A/D: fator maior que zero, 4 casas, inicial 1. Total = `valor unitário × quantidade × A/D`.
- Em veículos o A/D do contrato vale apenas para Km rodado (`cost_type = 'odometer'`, inclusive depois de convertido em `'rate'`, que preserva o valor). `idle`, `rental`, `variable` continuam em 1.
- Mudar o contrato não altera visitas já lançadas.
- A/D editável até `orders_visits.ov_is_filed = true`; depois, somente leitura na tela e no banco. Permissões existentes continuam valendo.
- Chamada sem A/D (APK antigo, fila antiga) mantém o comportamento atual: serviço copia o do serviço do contrato; material e veículo ficam sem `discount`.
- `services/dataService.ts` é só fachada: método novo = serviço + proxy `(...args: Parameters<…>): ReturnType<…> => …`.
- Imports relativos no app. Migrations são aplicadas manualmente pelo usuário no SQL Editor; **aplicar antes de publicar o app**.
- Há alterações não commitadas alheias a esta frente (`public/app_version.txt`, `views/Dashboards/DashboardUnitsAssetsTags.tsx`, `views/Departments/*`): trabalhar em branch própria e fazer `git add` só dos arquivos da tarefa.
- Antes de cada commit: `npx tsc --noEmit && npm test && npm run lint:eslint`.
- Commits terminam com `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Salvar o formulário do contrato antes de o A/D carregar (ou com falha na leitura) não pode sobrescrever o valor gravado com 1. (Tarefa 2)
2. Sem internet e sem o padrão em cache: a janela abre com o campo vazio e aviso, nunca com 1 silencioso. (Tarefa 3)
3. Fila offline com inclusão feita por versão anterior (sem `discount` em `options`) continua sincronizando. (Tarefa 4)
4. Digitação `0`, vazio ou `0,` na janela não permite confirmar. (Tarefa 3)
5. Toque duplo em "Incluir" gera um só lançamento. (Tarefa 3)

## File Structure

| Arquivo | Responsabilidade |
|---|---|
| `dev/supabase/migrations/20261222_add_contract_discount_factors.sql` (+ `_DOWN`, `_TESTE`) | Colunas, valor inicial, gatilhos |
| `services/companies/companiesService.ts` | Ler e gravar os fatores |
| `views/Contracts/ContractForm.tsx` | Três campos |
| `views/Contracts/Services/ContractServicesList.tsx`, `components/contracts/AddContractServiceModal.tsx` | A/D somente leitura |
| `components/ordersVisits/ordersVisitsCosts/LaunchAdModal.tsx` (novo) | Janela de confirmação |
| Três telas em `views/OrderVisit/` | Abrir a janela e enviar o A/D |
| `services/orders/visitsService.ts`, `services/materials/materialsService.ts`, `services/offline/*` | Gravar e enfileirar o A/D |

---

### Task 1: Migration

**Files:**
- Create: `dev/supabase/migrations/20261222_add_contract_discount_factors.sql`, `..._DOWN.sql`, `..._TESTE.sql`

**Interfaces:**
- Produces: `contracts.discount_factor_services`, `contracts.discount_factor_materials`, `contracts.discount_factor_odometer` (`numeric NOT NULL DEFAULT 1`, `CHECK (> 0)`).

Confira antes as colunas reais no banco vivo (MCP `supabase-ro`; ver `docs/agents/migrations-supabase.md`). Nenhuma view precisa mudar: o app lê os fatores direto de `contracts` (acrescente essa nota ao design no lugar de "atualizando as views").

- [ ] **Step 1: Escrever a migration**, idempotente, nesta ordem:
  1. As três colunas com os CHECKs.
  2. Valor inicial: `discount_factor_services` recebe o `discount` dos `contracts_services` não excluídos quando `count(DISTINCT COALESCE(discount,1)) = 1` e o valor é `> 0`. Materiais e Km ficam 1. Só executa quando a coluna acaba de ser criada (reexecutar não sobrescreve).
  3. `fc_contracts_services_discount_from_contract()`: `BEFORE INSERT ON contracts_services`, define `NEW.discount` com o fator do contrato e `NEW.value_total := COALESCE(NEW.amount,0) * COALESCE(NEW.value_unit,0) * NEW.discount`.
  4. `fc_contracts_discount_services_propagate()`: `AFTER UPDATE OF discount_factor_services ON contracts`, só quando `IS DISTINCT FROM`, atualiza `discount` e `value_total` de todos os serviços do contrato.
  5. `fc_block_filed_visit_discount()`: `BEFORE UPDATE ON` `orders_visits_services`, `orders_visits_assets_materials` e `orders_visits_vehicles`; quando `NEW.discount IS DISTINCT FROM OLD.discount` e a visita (`NEW.ov_id`) tem `ov_is_filed`, `RAISE EXCEPTION 'Visita arquivada: o A/D não pode mais ser alterado.'`.
  6. `SELECT` final listando contratos (id, code, valores distintos) cujos serviços têm A/D divergentes.
  - Todas as funções com `SET search_path TO 'public'`.
- [ ] **Step 2: Escrever o `_DOWN`** removendo gatilhos, funções e colunas.
- [ ] **Step 3: Escrever o `_TESTE`** (dentro de `BEGIN … ROLLBACK`) que verifica: inserir serviço herda o fator; mudar o fator para `0.9` atualiza `discount = 0.9` e `value_total`; `discount_factor_odometer = 0` é recusado; alterar `discount` em visita arquivada gera exceção; alterar outra coluna nela não é afetado por este gatilho.
- [ ] **Step 4: Pedir ao usuário** que aplique a migration e o `_TESTE` no SQL Editor e envie a saída, inclusive a lista de contratos divergentes.
- [ ] **Step 5: Commit** `feat(contratos): migration do A/D padrão por contrato`.

### Task 2: Fatores no contrato (serviço, formulário, serviços do contrato)

**Files:**
- Modify: `types/index.ts`, `services/companies/companiesService.ts`, `services/dataService.ts`, `views/Contracts/ContractForm.tsx`, `views/Contracts/Services/ContractServicesList.tsx`, `components/contracts/AddContractServiceModal.tsx`
- Test: `views/Contracts/ContractForm.test.tsx` (novo), `components/contracts/AddContractServiceModal.test.tsx`

**Interfaces:**
- Produces:
  - `export interface ContractAdFactors { services: number; materials: number; km: number }` em `types/index.ts`
  - `Contract.adServicesFactor?`, `adMaterialsFactor?`, `adKmFactor?: number`
  - `companiesService.getContractAdFactors(contractId: string): Promise<ContractAdFactors>` (lança em erro) e proxy em `dataService`
  - `AddContractServiceModal` ganha a prop `adFactor: number`

- [ ] **Step 1: Testes que falham**
  - `ContractForm`: `'carrega e salva os três A/D'` (mock devolve `{services:0.9, materials:1.15, km:1}`; campos mostram `0,9`, `1,15`, `1`; `onSave` recebe os três números).
  - `ContractForm`: `'falha ao ler o A/D não sobrescreve'` (mock rejeita; `onSave` recebe objeto **sem** `adServicesFactor`, `adMaterialsFactor`, `adKmFactor`; campos desabilitados).
  - `AddContractServiceModal`: com `adFactor={0.9}`, não há campo editável "Acréscimo/Desconto"; valor 100 e quantidade 2 mostram total `R$ 180,00`; `addContractService` recebe `discount: 0.9`.
- [ ] **Step 2:** `npx jest --config jest.config.cjs views/Contracts/ContractForm.test.tsx components/contracts/AddContractServiceModal.test.tsx` → FAIL.
- [ ] **Step 3: Implementar**
  - `createContract`/`updateContract` gravam as colunas só quando o campo é `!== undefined`.
  - `ContractForm`: na edição, lê por `getContractAdFactors(initialContract.id)` (não confiar em `initialContract`, que vem de várias consultas sem essas colunas); na criação, inicia em 1. Rótulos: "A/D serviços", "A/D materiais", "A/D Km rodado", com `NumberInput` + `AdjustHint` e `sanitizeCostNumber(…, 4)`; valor `<= 0` ou vazio bloqueia salvar.
  - `ContractServicesList`: A/D vira texto somente leitura; carrega o fator do contrato, usa-o ao incluir e passa ao modal; `handleSaveService` deixa de enviar `discount`.
- [ ] **Step 4:** mesmo comando → PASS.
- [ ] **Step 5: Commit** `feat(contratos): A/D de serviços, materiais e Km no contrato`.

### Task 3: Janela de lançamento

**Files:**
- Create: `components/ordersVisits/ordersVisitsCosts/LaunchAdModal.tsx`
- Test: `components/ordersVisits/ordersVisitsCosts/LaunchAdModal.test.tsx`

**Interfaces:**
- Consumes: `ContractAdFactors`, `dataService.getContractAdFactors`, `dataService.getOrderVisitById`.
- Produces:
```ts
interface LaunchAdModalProps {
  isOpen: boolean;
  visitId: string;
  kind: keyof ContractAdFactors;   // 'services' | 'materials' | 'km'
  itemLabel: string;
  onClose: () => void;
  onConfirm: (discount: number) => Promise<void>;
}
export const LaunchAdModal: React.FC<LaunchAdModalProps>
```

- [ ] **Step 1: Testes que falham**
  - `'sugere o A/D do contrato da visita'`: visita com `contractId:'7'`, fatores `{services:0.9,materials:1.15,km:0.8}`, `kind='materials'` → campo `1,15`, texto `Acréscimo 15%`; confirmar chama `onConfirm(1.15)`.
  - `'envia o valor editado'`: digitar `0,85` → `onConfirm(0.85)`.
  - `'não confirma zero nem vazio'`: para `''`, `'0'`, `'0,'` o botão "Incluir" está desabilitado.
  - `'sem padrão disponível o campo fica vazio'`: `getContractAdFactors` rejeita → campo `''`, texto "Padrão do contrato indisponível. Informe o A/D."; digitar `1` habilita.
  - `'visita sem contrato sugere 1'`.
  - `'toque duplo confirma uma vez'`: `onConfirm` pendente; dois cliques → 1 chamada.
- [ ] **Step 2:** rodar o arquivo → FAIL.
- [ ] **Step 3: Implementar** sobre `components/ui/Modal`, com `NumberInput`, `AdjustHint`, `AD_TOOLTIP` e `sanitizeCostNumber`. Reiniciar o estado a cada abertura e ignorar resposta de leitura antiga. Deve ficar acima do modal do `VisitSetupWizard`.
- [ ] **Step 4:** rodar → PASS.
- [ ] **Step 5: Commit** `feat(visitas): janela de lançamento com A/D`.

### Task 4: Gravar o A/D na inclusão (online e offline)

**Files:**
- Modify: `services/orders/visitsService.ts` (`addVehicleToOrderVisit`, `addServiceToOrderVisit`), `services/materials/materialsService.ts` (`addMaterialToAsset`), `services/offline/offlineFlowOps.ts`, `services/offline/offlineOps.ts`, `services/offline/offlineLayer.ts`, `services/offline/liveRead.ts`, `services/offline/fieldPackageService.ts`
- Test: `services/offline/offlineFlowOps.test.ts`

**Interfaces:**
- Produces: o parâmetro `options` dos três métodos de inclusão passa a ser `{ offlineUuid?: string; clientUuid?: string; discount?: number }`. Posições inalteradas: material `a[5]`, serviço `a[4]`, veículo `a[3]`.

- [ ] **Step 1: Testes que falham** (usar `store`, `ctxOf`, `read`, `insertCalls` já existentes)
  - Para os três métodos: `prepareArgs` com `{ discount: 0.9 }` preserva `discount` e acrescenta `offlineUuid`.
  - Material offline com `amount 2`, `valueUnit 10`, `discount 0.9` → `discount 0.9`, `valueTotal 18`.
  - Serviço offline com `options.discount 0.8` vence o `discount` do serviço em cache.
  - Veículo offline com `discount 0.9` → item com `discount 0.9`.
  - Sem `discount` (fila antiga): material `discount 1`, serviço usa o do cache, e o insert no servidor de material/veículo não tem a chave `discount`.
  - Online: insert dos três contém `discount: 0.9`; serviço com `value_total = amount * value_unit * 0.9`.
  - `updateMaterialInAsset` offline com `amount 2, valueUnit 10, discount 0.9` → `valueTotal 18` (hoje ignora o A/D).
- [ ] **Step 2:** `npx jest --config jest.config.cjs services/offline/offlineFlowOps.test.ts` → FAIL.
- [ ] **Step 3: Implementar.** Nos `prepareArgs`, espalhar o `options` recebido antes do `offlineUuid`. Registrar `getContractAdFactors` na lista de leituras offline de `offlineLayer.ts`, em `KEEP_AS_TODAY` (`liveRead.ts`) e nas tarefas por contrato de `fieldPackageService.ts`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5: Commit** `feat(visitas): grava o A/D informado no lançamento, inclusive offline`.

### Task 5: Telas de serviços e materiais

**Files:**
- Modify: `views/OrderVisit/OrderVisitService/OrderVisitServicesList.tsx`, `views/OrderVisit/OrderVisitAsset/OrderVisitAssetMaterials.tsx`
- Test: `OrderVisitServicesList.test.tsx` e `OrderVisitAssetMaterials.test.tsx` nas mesmas pastas (estender se existirem)

**Interfaces:**
- Consumes: `LaunchAdModal` (Tarefa 3), `options.discount` (Tarefa 4).

- [ ] **Step 1: Testes que falham**
  - Tocar em incluir abre a janela e **não** chama o serviço; confirmar com `0,9` chama `addServiceToOrderVisit(visitId, csId, uid, 1, { discount: 0.9 })`.
  - Material: `addMaterialToAsset(ovAssetId, materialId, 1, priceUnit, uid, { discount: 0.9 })`.
  - Cancelar não chama nada.
  - Materiais de visita com `isFiled: true`: campo "A / D (fator)" desabilitado.
- [ ] **Step 2:** rodar os dois arquivos → FAIL.
- [ ] **Step 3: Implementar.** Materiais obtém `visitId` pelo `ovId` de `getOrderVisitAssetById` (já carregado na tela) e `isFiled` por `getOrderVisitById`; incluir fica desabilitado enquanto o `ovId` não chegou. Serviços já recebe `isEditable={!visit.isFiled}`.
- [ ] **Step 4:** rodar → PASS.
- [ ] **Step 5: Commit** `feat(visitas): A/D no lançamento de serviços e materiais`.

### Task 6: Veículos (Km rodado)

**Files:**
- Modify: `types/index.ts` (`OrderVisitVehicle.discount?: number`), `services/orders/visitsService.ts` (`getOrderVisitVehicles` mapeia `discount`, padrão 1; novo método), `services/dataService.ts`, `services/offline/offlineOps.ts`, `services/offline/offlineLayer.ts`, `views/OrderVisit/OrderVisitVehicle/OrderVisitVehiclesList.tsx`
- Test: `views/OrderVisit/OrderVisitVehicle/OrderVisitVehiclesList.test.tsx`, `services/offline/offlineFlowOps.test.ts`

**Interfaces:**
- Consumes: `LaunchAdModal` com `kind="km"`.
- Produces: `visitsService.updateVehicleDiscount(visitVehicleId: string, discount: number): Promise<void>` (grava `discount` e `updated_at`), com proxy, entrada em `OFFLINE_WRITE_METHODS` e op offline com o mesmo `entityKey`, `tmpIdTable` e `visitId` de `updateVehicleKm`.

- [ ] **Step 1: Testes que falham**
  - Associar veículo abre a janela; confirmar chama `addVehicleToOrderVisit(visitId, vehicleId, userId, { discount: 0.9 })`.
  - Linha `odometer` mostra "A / D (fator)"; editar para `0,8` e sair do campo chama `updateVehicleDiscount('10', 0.8)`; valor inválido restaura o anterior sem gravar.
  - Com `recorderStart 1000`, `recorderEnd 1020`, `valueUnit 1`, `discount 0.9`, alterar o Km mantém o A/D no total otimista (`18`).
  - `isEditable={false}`: campo desabilitado.
  - Linhas `idle`, `rental`, `variable`, `rate`: sem campo editável.
  - Op offline: `updateVehicleDiscount` atualiza `discount` no cache.
- [ ] **Step 2:** rodar os dois arquivos → FAIL.
- [ ] **Step 3: Implementar.** Falha ao gravar mostra o erro do banco em `toast.error` e restaura o valor. Corrigir o total otimista de `handleUpdateKm` para multiplicar pelo A/D. `addIdleToOrderVisit` permanece com `discount: 1`. O A/D aparece para quem já edita a linha; valores em R$ seguem a permissão `orders_visits_costs`.
- [ ] **Step 4:** `npx tsc --noEmit && npm test && npm run lint:eslint` → sem erros.
- [ ] **Step 5: Commit** `feat(visitas): A/D do Km rodado no lançamento e na edição`.
