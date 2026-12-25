# Registrador obrigatório por posição — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** cobrar a leitura do registrador no relatório do ativo quando a posição de origem exige, com saída por motivo.

**Architecture:** `cfg_assets_tags_subs` ganha a marcação e `orders_visits_assets` ganha o motivo; as views `v_assets` e `v_orders_visits_assets` expõem os dois. As regras ficam em `utils/assetReportRules.ts`, sem React; a tela e a seção do registrador só as aplicam. O offline aproveita o catálogo e o mapa de campos que já existem.

**Tech Stack:** React 19 + TypeScript, Supabase (Postgres), Jest + Testing Library.

**Spec:** [docs/superpowers/specs/2026-12-25-registrador-obrigatorio-design.md](../specs/2026-12-25-registrador-obrigatorio-design.md)

> **Mudança depois da execução:** a marcação passou de `cfg_assets_tags_subs` para `cfg_units_assets_tags` (Editar Setor da unidade), na migration `20261285`. Os nomes de coluna e o formulário de Posições citados abaixo são os da primeira versão.

## Global Constraints

- Trabalhar em branch nova a partir da `main` (`feat/registrador-obrigatorio`), não na `build/apk-2.0.8`.
- Posição que vale: `before_tag_sub_id`. Sem posição = opcional.
- Posição opcional: tela, gravações e progresso idênticos aos de hoje.
- Colunas: `cfg_assets_tags_subs.requires_recorder boolean NOT NULL DEFAULT false`; `orders_visits_assets.recorder_waiver_reason text`.
- Colunas novas nas views, sempre no final: `v_assets.tag_sub_requires_recorder`; `v_orders_visits_assets.before_tag_sub_requires_recorder` e `.recorder_waiver_reason`. Nunca `DROP VIEW`.
- Textos exatos:
  - faltando: `Informe a leitura do registrador (antes e depois)`
  - precisa ser igual: `Sem mudança de local, o registrador Depois deve ser igual ao Antes`
  - precisa ser diferente: `Ativo movimentado: o registrador Depois deve ser diferente do Antes`
  - aviso da seção: `Obrigatório nesta posição`
- A migration é aplicada pelo usuário, à mão, antes de publicar o app.
- Verificação antes de cada commit: `npx tsc --noEmit && npm test && npm run lint:eslint`.

## Review Focus

1. **Relatório com `has_recorder = false` sem motivo** (antigo ou criado offline) em posição obrigatória: é cobrado, e digitar a leitura liga a chave no banco; senão o PDF esconderia o valor. Testes nas Tasks 3 e 4.
2. **Movimentação ligada depois da leitura espelhada:** o Depois destrava e o reporte pede valor diferente; ao desligar, pede igual e oferece copiar, sem sobrescrever sozinho. Testes nas Tasks 3 e 4.
3. **Texto inválido ("12a") ou `0`:** inválido conta como faltando; zero é leitura válida. Teste na Task 3.
4. **Motivo só com espaços:** não destrava. Testes nas Tasks 3 e 4.
5. **Relatório somente leitura** (aprovado antes da regra): mostra o que foi gravado, sem selo de erro. Teste na Task 4.

---

### Task 1: Migration

**Files:**
- Create: `dev/supabase/migrations/20261284_recorder_required_by_position.sql` e `..._DOWN.sql`

**Interfaces:**
- Produces: as colunas listadas em Global Constraints.

- [ ] **Step 1:** pedir ao usuário para rodar no SQL Editor `SELECT pg_get_viewdef('public.v_assets'::regclass, true);` e `SELECT pg_get_viewdef('public.v_orders_visits_assets'::regclass, true);`. Comparar com `20261206_add_assets_tags_subs_locations.sql`, a última definição no repositório. Se diferirem, vale a do banco.
- [ ] **Step 2:** escrever a migration em `BEGIN`/`COMMIT`: os dois `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`; as duas views com `CREATE OR REPLACE VIEW ... WITH (security_invoker = true)`, iguais às atuais e com estas colunas no fim do `SELECT`; `NOTIFY pgrst, 'reload schema';`.

```sql
-- v_assets
COALESCE(cfg_assets_tags_subs.requires_recorder, false) AS tag_sub_requires_recorder
-- v_orders_visits_assets
COALESCE(before_tags_subs.requires_recorder, false) AS before_tag_sub_requires_recorder,
orders_visits_assets.recorder_waiver_reason
```

- [ ] **Step 3:** escrever o `_DOWN` no padrão de `20261206_..._DOWN.sql`: views com `false AS ...` e `NULL::text AS recorder_waiver_reason`, depois `DROP COLUMN` das duas colunas. Avisar no cabeçalho que os motivos são apagados.
- [ ] **Step 4:** no fim da migration, a conferência comentada. Resultado esperado: linhas com `false` e nulo.

```sql
-- SELECT id, tag_sub_requires_recorder FROM public.v_assets LIMIT 1;
-- SELECT id, before_tag_sub_requires_recorder, recorder_waiver_reason FROM public.v_orders_visits_assets LIMIT 1;
```

- [ ] **Step 5:** commit `feat(banco): registrador obrigatório por posição`.

### Task 2: Dados — cadastro, relatório, ativo e offline

**Files:**
- Modify: `types/index.ts`, `services/assets/assetTagsService.ts`, `services/assets/assetsService.ts`, `services/orders/visitsService.ts`, `services/offline/offlineOps.ts`, `services/offline/offlineFlowOps.ts`, `views/Settings/Assets/AssetTagSubs/AssetTagSubForm.tsx`
- Test: `services/assets/assetTagsService.requiresRecorder.test.ts` (novo), `views/Settings/Assets/AssetTagSubs/AssetTagSubForm.test.tsx` (novo), `services/assets/assetsService.subLocation.test.ts`, `services/orders/visitsService.subLocation.test.ts`, `services/offline/offlineFlowOps.test.ts`

**Interfaces:**
- Consumes: colunas da Task 1.
- Produces:
  - `AssetTagSub.requiresRecorder?: boolean`
  - `Asset.tagSubRequiresRecorder?: boolean`
  - `OrderVisitAsset.recorderRequired?: boolean` e `recorderWaiverReason?: string | null`
  - `updateOrderVisitAsset` aceita `recorder_waiver_reason: string | null`

- [ ] **Step 1: testes que falham.**
  - `getAssetTagSubs`: linha com `requires_recorder: true` → `requiresRecorder: true`; sem a coluna → `false`.
  - `createAssetTagSub` grava `requires_recorder`; `updateAssetTagSub('1', { isAvailable: false })` **não** grava `requires_recorder` (a lista liga/desliga a situação assim).
  - Formulário: posição nova salva com `requiresRecorder: false`; escolher "Obrigatória" em "Leitura do registrador" chama `onSave` com `requiresRecorder: true`; editar uma marcada abre em "Obrigatória".
  - `getAssetById`: `tag_sub_requires_recorder: true` → `tagSubRequiresRecorder: true`.
  - `getOrderVisitAssets` e `getOrderVisitAssetById`: `before_tag_sub_requires_recorder: true, recorder_waiver_reason: 'visor quebrado'` → `recorderRequired: true, recorderWaiverReason: 'visor quebrado'`.
  - `copyOrderVisitAssetReport` (mesmo com motivo na origem) e `changeOrderVisitAsset` gravam `recorder_waiver_reason: null`.
  - Offline: incluir ativo do catálogo com `tagSubRequiresRecorder: true` → item com `recorderRequired: true, recorderWaiverReason: null`; `updateOrderVisitAsset(['7', { recorder_waiver_reason: 'visor quebrado' }])` → cache com `recorderWaiverReason: 'visor quebrado'`.
- [ ] **Step 2:** `npx jest --config jest.config.cjs services/assets services/orders/visitsService.subLocation.test.ts services/offline/offlineFlowOps.test.ts views/Settings/Assets/AssetTagSubs` → FAIL nos casos novos.
- [ ] **Step 3:** implementar. Pontos que não se adivinham:
  - `assetsService`: três mapeamentos (`getAssets`, a busca com filtros e `getAssetById`), junto de `tagSubLocationId`; o catálogo offline depende das listas.
  - `getOrderVisitAssetById`: ler da view; **não** incluir a coluna no `select` direto da tabela.
  - `copyOrderVisitAssetReport`: `null` explícito em `reportUpdate`, fora de `REPORT_FIELDS`.
  - `offlineOps`: `recorder_waiver_reason: 'recorderWaiverReason'` em `OVA_FIELD_MAP`.
  - Formulário: `Select` com opções `Opcional` e `Obrigatória`, abaixo de "Descrição".
- [ ] **Step 4:** mesmo comando → PASS; `npx tsc --noEmit` limpo.
- [ ] **Step 5:** commit `feat(ativos): posição informa se a leitura do registrador é obrigatória`.

### Task 3: Regras do registrador

**Files:**
- Modify: `utils/assetReportRules.ts`
- Test: `utils/assetReportRules.test.ts`

**Interfaces:**
- Consumes: `MovementDestination`, `OrderVisitAssetView` (já existentes).
- Produces:

```ts
/** Mudou cliente, unidade, setor/posição, localização ou local. Só situação/prioridade = false. */
export const isPhysicalMovement: (asset: OrderVisitAssetView | null | undefined, isMoved: boolean, d: MovementDestination) => boolean;

export type RecorderState = 'optional' | 'waived' | 'missing' | 'must-match' | 'must-differ' | 'ok';
export interface RecorderInput {
    required: boolean; hasRecorder: boolean; waiverReason: string | null | undefined;
    before: number | null; after: number | null; physicalMovement: boolean;
}
export const getRecorderState: (i: RecorderInput) => RecorderState;
export const RECORDER_MESSAGES: Record<'missing' | 'must-match' | 'must-differ', string>;
```

  - `ReportCheckInput` e `ProgressInput` ganham `recorderState: RecorderState`; `ReportProblem` ganha `'recorder'`; `ProgressSection` ganha `'recorder'`.

- [ ] **Step 1: testes que falham.**

```ts
describe('getRecorderState', () => {
    const base: RecorderInput = { required: true, hasRecorder: true, waiverReason: null, before: 10, after: 10, physicalMovement: false };
    it.each<[string, Partial<RecorderInput>, RecorderState]>([
        ['posição opcional', { required: false, before: null, after: null }, 'optional'],
        ['destravado com motivo', { hasRecorder: false, waiverReason: 'visor quebrado', before: null }, 'waived'],
        ['desligado sem motivo é cobrado', { hasRecorder: false, before: null, after: null }, 'missing'],
        ['motivo só com espaços não destrava', { hasRecorder: false, waiverReason: '  ', before: null }, 'missing'],
        ['chave ligada ignora motivo antigo', { waiverReason: 'x', before: null }, 'missing'],
        ['falta o depois', { after: null }, 'missing'],
        ['zero é leitura válida', { before: 0, after: 0 }, 'ok'],
        ['sem movimentação, iguais', {}, 'ok'],
        ['sem movimentação, diferentes', { after: 12 }, 'must-match'],
        ['movimentado, iguais', { physicalMovement: true }, 'must-differ'],
        ['movimentado, diferentes', { physicalMovement: true, after: 12 }, 'ok'],
    ])('%s', (_n, patch, expected) => expect(getRecorderState({ ...base, ...patch })).toBe(expected));
});
```

  - `isPhysicalMovement` (com `asset` e `sameDest` do arquivo): `isMoved: false` → `false` mesmo com destino diferente; só `afterStatusId: 'S2'` → `false`; só `afterPriorityId: 3` → `false`; cada um de `afterClientId`, `afterUnitId`, `afterUnitAssetTagId`, `afterLocation`, `afterSubLocationId` diferente → `true`.
  - `checkReport`: `missing`, `must-match` e `must-differ` → `{ ok: false, problem: 'recorder', level: 'error', message: RECORDER_MESSAGES[estado] }`; `optional`, `waived` e `ok` → `{ ok: true }`; movimentação incompleta é cobrada antes do registrador.
  - `buildProgressSpecs`: `optional` e `waived` → sem item; os demais → `{ key: 'recorder', label: 'Registrador', section: 'recorder' }` por último, com `done` só em `ok`.
  - Casos existentes: acrescentar `recorderState: 'optional'` às bases, sem mudar as expectativas.
- [ ] **Step 2:** `npx jest --config jest.config.cjs utils/assetReportRules.test.ts` → FAIL (exportações ausentes).
- [ ] **Step 3:** implementar; em `checkReport`, a cobrança do registrador é a última.
- [ ] **Step 4:** mesmo comando → PASS. O `tsc` ainda acusa a tela, que não passa `recorderState`: passar `'optional'` fixo nos dois pontos para este commit compilar; a Task 4 troca.
- [ ] **Step 5:** commit `feat(relatorio): regras do registrador obrigatório`.

### Task 4: Seção do registrador, janela do motivo e tela

**Files:**
- Create: `components/ordersVisits/ordersVisitsAssets/assetReport/RecorderWaiverModal.tsx`
- Modify: `components/ordersVisits/ordersVisitsAssets/assetReport/AssetReportRecorderSection.tsx`, `views/OrderVisit/OrderVisitAsset/OrderVisitAssetReport.tsx`
- Test: `components/ordersVisits/ordersVisitsAssets/assetReport/AssetReportRecorderSection.test.tsx` (novo), `views/OrderVisit/OrderVisitAsset/OrderVisitAssetReport.test.tsx`

**Interfaces:**
- Consumes: Task 2 (`recorderRequired`, `recorderWaiverReason`) e Task 3.
- Produces:
  - `RecorderWaiverModal({ isOpen: boolean; onClose: () => void; onConfirm: (reason: string) => void })`: `Modal`, `Textarea` e `Button`, no padrão de `RevertFinancialApprovalModal`; título "Destravar registrador", campo "Motivo", botões "Cancelar" e "Confirmar"; entrega o motivo sem espaços nas pontas.
  - `AssetReportRecorderSection` ganha `state: RecorderState`, `physicalMovement: boolean`, `waiverReason: string | null` e `onWaive: (reason: string) => void`. `hasRecorder` já chega com o valor efetivo.

- [ ] **Step 1: testes da seção que falham** (todos com `state` diferente de `optional`, salvo o primeiro):
  - `state="optional"`: Depois editável; desligar chama `onToggle(false)` direto; sem "Obrigatório nesta posição".
  - `missing`: mostra "Obrigatório nesta posição" e o selo "faltando"; com `isReadOnly`, sem selo.
  - Desligar abre a janela e não chama `onToggle`; "Confirmar" desabilitado com `'  '`; `' visor quebrado '` chama `onWaive('visor quebrado')`; "Cancelar" não chama nada.
  - `waived`: mostra `Motivo: visor quebrado`, sem os campos; ligar chama `onToggle(true)`.
  - `physicalMovement: false` → Depois desabilitado; `true` → habilitado.
  - `must-match` → mensagem e botão "Copiar valor de Antes para Depois"; `must-differ` → mensagem.
- [ ] **Step 2: testes da tela que falham.** O mock da seção passa a expor `data-state` e botões que chamam `onBeforeChange('100')`, `onToggle(true)` e `onWaive('visor quebrado')`.
  - Ativo com `recorderRequired: true`, sem leitura: progresso contém `recorder:false`; "Reportar" mostra o toast `Informe a leitura do registrador (antes e depois)` e não abre a confirmação.
  - `onBeforeChange('100')` sem movimentação → `queueSave({ before_recorder: 100, after_recorder: 100, has_recorder: true })`; `data-state` vira `ok`.
  - Mesmo caso com o ativo movido para outra unidade → `queueSave({ before_recorder: 100, has_recorder: true })`.
  - Leitura 100/100 e depois "trocar unidade" → `data-state` vira `must-differ` e nenhuma gravação altera `after_recorder`.
  - `onWaive` → `saveNow({ has_recorder: false, recorder_waiver_reason: 'visor quebrado' })`, progresso sem `recorder` e "Reportar" abre a confirmação.
  - `onToggle(true)` → `saveNow({ has_recorder: true, recorder_waiver_reason: null })`.
  - `recorderRequired` ausente: `onBeforeChange('100')` → `queueSave({ before_recorder: 100 })`, como hoje.
- [ ] **Step 3:** `npx jest --config jest.config.cjs components/ordersVisits/ordersVisitsAssets/assetReport views/OrderVisit/OrderVisitAsset/OrderVisitAssetReport.test.tsx` → FAIL nos casos novos.
- [ ] **Step 4:** implementar. Na tela:
  - estado `recorderWaiverReason`, iniciado por `initialAsset` e atualizado em `loadPageData`;
  - `required = !!asset?.recorderRequired`;
  - valor efetivo da chave: `hasRecorder || (required && !isReadOnly && !recorderWaiverReason?.trim())`;
  - `getRecorderState` com `parseRecorder(...)` alimenta a seção, o `checkReport` e o progresso;
  - `onAfterChange` e copiar também gravam `has_recorder: true` quando `required`;
  - sem `useEffect` que grave leitura.
- [ ] **Step 5:** mesmo comando → PASS; depois a verificação completa.
- [ ] **Step 6:** commit `feat(relatorio): registrador obrigatório com motivo para destravar`.

### Task 5: Publicação e conferência

- [ ] **Step 1:** o usuário aplica a migration e roda a conferência do fim do arquivo; depois reinicia o container `rest` no Portainer. Um passo por vez, com o comando pronto.
- [ ] **Step 2:** com `npm run dev`, marcar uma posição de teste como Obrigatória e conferir num relatório em rascunho: sem leitura não reporta; Antes preenche Depois; trocar a unidade pede valor diferente; destravar com motivo tira o item do progresso.
- [ ] **Step 3:** abrir o PR. O deploy (Easypanel) e o novo APK ficam com o usuário, **depois** da migration: sem a coluna, copiar relatório, trocar ativo e salvar posição falham.

## Atenção na integração

A branch guardada `feat/fluxo-relatorio-ativo` altera os mesmos arquivos da tela, do `visitsService` e do `assetReportShared`. Quando for retomada, a cópia da sessão de edição precisa incluir `recorder_waiver_reason`.
