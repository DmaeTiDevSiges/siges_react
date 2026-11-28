# Disponibilidade sem internet — Plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: `superpowers:executing-plans` (ou `superpowers:subagent-driven-development`), tarefa por tarefa.

**Objetivo:** informar a disponibilidade de setores sem internet, com envio na ordem do horário do celular e o mesmo processamento do informe online.

**Arquitetura:** uma função nova no banco envolve a atual (idempotente, respeita a ordem). O app ganha um único método de envio, usado online e pela fila. As telas leem, sem internet, uma base baixada em lote, na qual os informes pendentes são aplicados localmente.

**Tecnologias:** React 19, TypeScript, Supabase (SQL manual), camada `services/offline`, Jest.

**Desenho:** [PLANO_DISPONIBILIDADE_OFFLINE.md](PLANO_DISPONIBILIDADE_OFFLINE.md) — ler junto.

## Restrições globais

- `reported_at` = horário do celular no toque em Salvar (`getBrazilTimestamp()`); `created_at` = `timezone('America/Sao_Paulo', now())` no servidor.
- Não alterar o corpo de `report_unit_asset_tag_availability`.
- Selo: `Enviado sem internet · chegou em dd/mm às hh:mm`, com `formatDateInBrazil`.
- `dataService` é só fachada (formato `nome: (...args) => svc.nome(...args)`).
- Leituras e gravações offline só passam pela camada `services/offline`; telas não montam cache.
- Preservar o fim de linha dos arquivos (há arquivos CRLF).
- Migration aplicada pelo usuário **antes** de publicar o app.
- Branch `feat/disponibilidade-offline`, criada a partir de `feat/sub-posicao-ativos`.
- Antes de cada commit: `npx tsc --noEmit` e os testes da tarefa; no fim, `npm test && npm run lint:eslint && npm run build`.

## Pontos de atenção da revisão

1. Rede cai depois de o banco gravar e antes de o app receber a resposta: não duplica (Tarefas 1 e 2).
2. Três informes seguidos sem internet no mesmo setor e no pai: sobem em ordem e a tela mostra o resultado de cada um (Tarefas 3 e 5).
3. Informe antigo de um pai não derruba filho informado depois (Tarefa 1).
4. Foto de informe antigo não vira a foto atual do setor (Tarefa 2).
5. App fechado com informes na fila: ao reabrir, a base local ainda mostra o que foi informado, mesmo após novo download (Tarefas 4 e 5).

---

### Task 1: Banco

**Arquivos:** criar `dev/supabase/migrations/20261207_offline_unit_availability.sql` e `_DOWN.sql`.

**Produz:**
- `assets_available.offline_uuid uuid` (índice único parcial), `is_offline boolean NOT NULL DEFAULT (coalesce(current_setting('siges.offline_report', true), '') = 'on')`, `offline_applied boolean`.
- `report_unit_asset_tag_availability_offline(p_offline_uuid uuid, p_is_offline boolean, p_payload jsonb) RETURNS jsonb` → `{"id": bigint, "applied": boolean}`. `p_payload` usa as chaves dos parâmetros da função atual sem `p_created_at` (`p_unit_asset_tag_id`, …, `p_reported_at`, …, `p_is_web`).

- [ ] **Passo 1:** pedir ao usuário (ou ler pelo `supabase-ro`) o banco vivo: definição de `report_unit_asset_tag_availability`; views e funções que leem `assets_available.created_at`:

```sql
SELECT pg_get_functiondef(p.oid) FROM pg_proc p WHERE p.proname = 'report_unit_asset_tag_availability';
SELECT 'view' AS tipo, viewname AS nome FROM pg_views WHERE schemaname='public' AND definition ILIKE '%assets_available%' AND definition ILIKE '%created_at%'
UNION ALL SELECT 'function', proname FROM pg_proc WHERE pronamespace='public'::regnamespace AND prosrc ILIKE '%assets_available%' AND prosrc ILIKE '%created_at%';
```
Esperado: nenhuma calcula disponibilidade ordenando ou agrupando por `created_at`. Se alguma calcular, parar e avisar o usuário.

- [ ] **Passo 2:** escrever a função, `SECURITY INVOKER`, `SET search_path = public`, `GRANT EXECUTE` só a `authenticated` e `service_role`:
  1. `offline_uuid` existente → devolver `{id, applied: offline_applied}`.
  2. `SELECT … FOR UPDATE` do nó.
  3. `v_reported := LEAST((p_payload->>'p_reported_at')::timestamp, v_now)`.
  4. Antigo = `last_reported_at > v_reported` no nó **ou**, quando `p_is_available = false`, em qualquer descendente ativo (arestas `parent_id` e `cfg_units_assets_tags_links`, CTE recursiva).
  5. Se `p_is_offline`, `set_config('siges.offline_report', 'on', true)`.
  6. Antigo → `INSERT` só em `assets_available` com as colunas do insert da função atual (`processing_id = 2`). Senão → chamar a função atual com `p_created_at = v_now::text` e `p_reported_at = v_reported::text`.
  7. Gravar `offline_uuid` e `offline_applied` na linha devolvida. Desligar a variável.
  - `NODE_UNDER_CASCADE` sobe sem tratamento (vale para o caso "aplicado"; o caso antigo entra no histórico mesmo com o setor bloqueado).

- [ ] **Passo 3:** `_DOWN`: remover a função e as três colunas (sem `CASCADE`).
- [ ] **Passo 4:** usuário aplica e roda, dentro de `BEGIN; … ROLLBACK;`, um teste: mesmo uuid duas vezes (um só registro); informe com hora antiga (`applied: false`, `last_reported_at` inalterado); informe novo (`applied: true`, `is_offline = true`).
- [ ] **Passo 5:** commit `feat(db): informe de disponibilidade sem internet`.

---

### Task 2: Envio único (online e fila)

**Arquivos:** criar `services/assets/unitAvailabilityService.ts` (+ `.test.ts`); modificar `services/assets/assetTagsService.ts`, `services/dataService.ts`, `views/Units/UnitAssetTagAvailableForm.tsx`, `types/index.ts`.

**Produz:**
```ts
interface AvailabilityReport {
  offlineUuid: string; queued?: boolean; reportedAt: string;
  unitAssetTagId: string; unitId: number; assetTagId: number; assetTagSubId: number | null;
  isAvailable: boolean; reasonId?: string; comments?: string; reportedById: string;
  reportedLatitude: number | null; reportedLongitude: number | null;
  unitLatitude: number | null; unitLongitude: number | null; unitReportedDistance: number | null;
  providerCompanyId?: number; isWeb: boolean;
  notification: { message: string; systemParentId: string | number | null } | null;
}
submitUnitAvailability(report: AvailabilityReport, photo?: File | null): Promise<{ id: number; applied: boolean }>
```

- [ ] **Passo 1: testes** (Supabase, R2 e WhatsApp simulados):
  - aplicado com foto: RPC nova → upload `companies/1/units/<unitId>/assets_available/<id>.webp` → vínculo → mensagem com `imageUrl`;
  - `applied: false`: foto vinculada ao histórico, **sem** mensagem;
  - `notification: null`: sem mensagem;
  - vínculo da foto atualiza `cfg_units_assets_tags` com `.eq('last_asset_available_id', id)`;
  - função ausente (`PGRST202`) e `queued !== true`: usa o caminho atual (`updateUnitAssetTagAvailability`); com `queued: true`: erro `O banco ainda não tem a função de disponibilidade sem internet (migration 20261207).`;
  - `NODE_UNDER_CASCADE` com `queued: true`: erro com `code: 'SG409'` e a mensagem amigável atual;
  - falha no upload ou no vínculo: o método rejeita (hoje o erro do vínculo é ignorado).
- [ ] **Passo 2:** ver falhar. **Passo 3:** implementar; `p_is_offline = report.queued === true`. Falha da mensagem não rejeita (como hoje).
- [ ] **Passo 4:** o formulário monta o `AvailabilityReport` no toque (uuid, `reportedAt`, texto da mensagem com esse horário; `notification` só se mudou a situação ou continua indisponível) e chama `dataService.submitUnitAvailability`. Testar o formulário: online chama uma vez com foto.
- [ ] **Passo 5:** commit `refactor(disponibilidade): envio único do informe`.

---

### Task 3: Base local e cascata (funções puras)

**Arquivos:** criar `services/offline/availabilityBase.ts` (+ `.test.ts`); modificar `services/assets/assetTagsService.ts` (extrair mapeadores).

**Produz:**
```ts
interface AvailabilityBase { units: any[]; tagViews: any[]; nodes: any[]; links: any[]; reasons: any[]; companies: any[]; users: any[] }
applyReportToBase(base: AvailabilityBase, report: AvailabilityReport, photoUrl?: string): AvailabilityBase   // não muda a entrada
cascadeInfoFromBase(base, nodeId: string): { underCascade: boolean; cascadeRootName: string | null }
```
Mapeadores exportados pelo serviço, usados online e offline: `mapUnitAssetTagGroups(rows)`, `mapUnitAssetTagItems(rows, companies, reasons, users)`, `mapUnitAssetTagDetail(viewRow, unitRow, clientName)`.

- [ ] **Passo 1: testes** com pai A, filho B, e C filho de A e D. As regras são as da seção "CASCATA" de `20261001_unit_sector_multi_parent.sql` (ler antes):
  - A indisponível → B indisponível e bloqueado, com `pre_cascade_state`; C continua disponível (D disponível);
  - D também indisponível → C bloqueado;
  - A disponível → B restaurado ao estado anterior; C restaurado;
  - filho que já estava indisponível antes continua indisponível com o motivo próprio;
  - `cascadeInfoFromBase(B)` devolve o nome da raiz;
  - informe com `reportedAt` anterior ao `last_reported_at` do nó (ou de descendente, se indisponível) não altera a base;
  - os três mapeadores produzem o mesmo resultado que o serviço produzia (teste de caracterização escrito **antes** da extração).
- [ ] **Passos 2–4:** falhar, implementar, passar. **Passo 5:** commit.

---

### Task 4: Download e leituras sem internet

**Arquivos:** criar `services/assets/availabilityBaseService.ts`; modificar `services/offline/offlineCatalogDownload.ts`, `offlineAutoSync.ts`, `offlineAutoSyncPlan.ts`, `offlineLayer.ts`, `dataService.ts`; teste `services/offline/availabilityReads.test.ts`.

**Consome:** `AvailabilityBase`, mapeadores, `cascadeInfoFromBase`, `applyReportToBase`.

**Produz:** `getUnitAvailabilityBase(): Promise<AvailabilityBase>`; `downloadAvailabilityBase(): Promise<void>` (catálogo `availability:base`).

- [ ] **Passo 1: testes** com a camada real: após o download, sem internet, respondem `getUnitById`, `getUnitAssetTags`, `getUnitAssetTagsItems`, `getUnitAssetTagItemById`, `getUnitAssetTagCascadeInfo`, `getAssetsUnavailableReasons` para uma unidade **nunca aberta**; consulta paginada traz mais de 1.000 linhas; lista vazia ou erro não substitui a base guardada; download com informe na fila reaplica o informe sobre a base nova.
- [ ] **Passo 2:** ver falhar. **Passo 3:** implementar: consultas paginadas de 1.000 com ordem por `id`, erro propagado; com internet, as leituras seguem como hoje; sem internet, saem da base. `getAssets` e movimentações de unidade não baixada devolvem lista vazia sem aviso.
- [ ] **Passo 4:** agendar no download automático: unidades a cada 6 h; `nodes`/`tagViews` também no gatilho `reconnect`.
- [ ] **Passo 5:** commit.

---

### Task 5: Fila

**Arquivos:** criar `services/offline/offlineAvailabilityOps.ts` (+ `.test.ts`); modificar `offlineLayer.ts`, `offlineOps.ts` (registro), `pendingOps.ts`.

**Consome:** `submitUnitAvailability`, `applyReportToBase`, `compressForOffline`, `saveOfflineFile`.

**Produz:** operação `submitUnitAvailability` com `entityKey = availability:unit:<unitId>`, `skipLocalOnOnline: true`, rótulo `Disponibilidade do setor`.

- [ ] **Passo 1: testes:** `prepareArgs` mantém `offlineUuid` e `reportedAt`, marca `queued: true` e troca a foto por referência; `applyLocal` grava a base e as leituras seguintes mostram o informe; três informes saem na ordem; erro no primeiro segura os da mesma unidade e libera outra unidade; `SG409` vira "Recusada"; descartar remove a foto e a base volta ao estado do servidor no próximo download; envio online que perde a rede vai para a fila com o **mesmo** uuid.
- [ ] **Passo 2:** ver falhar. **Passo 3:** implementar; com envio pendente da unidade, as leituras da Tarefa 4 usam a base local mesmo com internet.
- [ ] **Passo 4:** o formulário mostra, sem internet, só o aviso padrão da fila (não "atualizada com sucesso") e não exige leitura do servidor para fechar. Commit.

---

### Task 6: Selo "Enviado sem internet"

**Arquivos:** modificar `services/assets/assetTagsService.ts` (`getUnitAssetTagItemById`), `views/Units/UnitAssetTagAvailableDetails.tsx`; teste da tela.

**Produz:** `last_report_is_offline: boolean`, `last_report_arrived_at: string | null` (de `assets_available.id = last_asset_available_id`).

- [ ] Teste: com `is_offline`, aparece `Enviado sem internet · chegou em 28/11 às 12:00` abaixo de quem informou; sem a marca, nada; falha ao ler a marca (migration ausente) não quebra a tela. Implementar e commitar.

---

### Task 7: Verificação

- [ ] `npx tsc --noEmit && npm test && npm run lint:eslint && npm run build`.
- [ ] Em aparelho: abrir o Meu Painel com internet; modo avião; em uma unidade nunca aberta, informar pai indisponível, pai disponível e filho indisponível, com foto; fechar e reabrir o app; reconectar; conferir `assets_available` (ordem, `is_offline`, `created_at`), situação, selo e mensagens.
- [ ] Atualizar a situação no desenho.
