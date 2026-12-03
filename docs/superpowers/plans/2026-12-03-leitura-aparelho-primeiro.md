# Leitura no aparelho primeiro — Implementation Plan (entregas 1 e 2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Com o dado no aparelho, o técnico não espera mais que cerca de 2 s por ele em buscas de catálogo e em dados vivos da visita.

**Architecture:** Tudo fica na camada offline instalada sobre o `dataService` (`services/offline/offlineLayer.ts`). Buscas de catálogo respondem pela cópia local; as demais leituras dão 2 s ao servidor e depois usam a cópia. Os downloads passam a ler por um caminho que nunca responde com a cópia por prazo.

**Tech Stack:** TypeScript, React 19, Jest (ts-jest, projeto `node`).

**Spec:** `docs/superpowers/specs/2026-12-03-leitura-aparelho-primeiro-design.md`

**Fora deste plano:** entrega 3 (cadastros estáveis e opções dos filtros dos dashboards) e entrega 4 (disponibilidade). Dependem das entregas 2 a 4 do plano de versões e terão plano próprio.

**Ordem:** executar depois da entrega 1 do plano de versões (`2026-12-03-sincronizacao-versoes-disponibilidade.md`).

## Global Constraints

- Regras valem só com `isOfflineSupported()`. Sem conexão (`!isOnline()`), o comportamento é o de hoje.
- Prazo do servidor: `READ_DEADLINE_MS = 2000`.
- Tetos de catálogo: 10.000 materiais (`MATERIALS_CATALOG_LIMIT`), 1.000 veículos (`VEHICLES_CATALOG_LIMIT`), 5.000 ativos por unidade.
- Sem mudança na fila (outbox), no formato do cache, no banco ou nas gravações. Nenhuma migration.
- Erro que não é de rede (permissão, validação) recebido dentro do prazo continua subindo.
- Imports relativos; textos e comentários em português; datas com `formatDateInBrazil`.
- Antes de começar: o repositório tem alterações não commitadas (fotos do odômetro), inclusive em `offlineLayer.ts`. Elas precisam ser commitadas à parte primeiro, com autorização do usuário.
- Antes de cada commit: `npx tsc --noEmit && npm test && npm run lint:eslint`.

## Review Focus

1. Download (preparo ou automático) em rede lenta não pode receber a cópia antiga e marcar como baixado (Task 2).
2. Resposta atrasada não pode sobrescrever o que o técnico gravou nesse intervalo (Task 6).
3. Busca por unidade com setor ou escopo de clientes não pode cair na cópia local, que ignora esses filtros (Task 4).
4. Ativo recém-editado ou movido continua com o dado antigo na busca por unidade até o catálogo ser baixado de novo. É consequência da regra 1; conferir no teste em aparelho se é aceitável na troca de ativo (`AssetReportSwapPage`).
5. Catálogo guardado vazio (download que falhou e devolveu `[]`) deve consultar o servidor (Task 3).

---

### Task 1: Prazo com reserva

**Files:**
- Create: `services/offline/deadline.ts`
- Test: `services/offline/deadline.test.ts`

**Interfaces:**
- Produces: `READ_DEADLINE_MS = 2000`; `withDeadline<T>(server: () => Promise<T>, fallback: () => Promise<T | undefined>, ms?: number, onLate?: () => void): Promise<T>`

- [ ] **Step 1: Testes que falham** (usar `jest.useFakeTimers()` e `advanceTimersByTimeAsync`)
  - `servidor responde dentro do prazo`: resultado do servidor; `fallback` não é chamado.
  - `prazo estoura com cópia`: após 2000 ms devolve a cópia; `onLate` chamado 1 vez; a promessa do servidor segue rodando.
  - `prazo estoura sem cópia` (`fallback` devolve `undefined`): espera e devolve o servidor.
  - `cópia vazia é cópia`: `fallback` devolvendo `[]` ou `null` resolve com esse valor.
  - `erro dentro do prazo`: `rejects` com o mesmo erro.
  - `erro depois do prazo`: já resolveu com a cópia; nenhuma rejeição sem tratamento.
  - `fallback que lança`: vale o servidor.
- [ ] **Step 2:** `npx jest --config jest.config.cjs services/offline/deadline.test.ts` → FAIL (módulo inexistente).
- [ ] **Step 3:** Implementar `withDeadline`. O timer é limpo quando o servidor responde antes.
- [ ] **Step 4:** Rodar o mesmo comando → PASS.
- [ ] **Step 5:** Commit `feat(offline): leitura com prazo e cópia de reserva`.

### Task 2: Downloads leem sempre pelo caminho sem prazo

**Files:**
- Create: `services/offline/serverData.ts`
- Modify: `services/offline/offlineLayer.ts`, `services/offline/offlineCatalogDownload.ts`, `services/offline/fieldPackageService.ts`, `services/offline/offlineAutoSync.ts`
- Test: `services/offline/serverData.test.ts`

**Interfaces:**
- Produces: `registerServerMethod(name: string, fn: (...args: any[]) => any): void`; `serverData<T extends object>(target: T): T`, um Proxy que devolve o método registrado e, sem registro, o de `target`.
- A camada registra, para cada leitura de `OFFLINE_READ_METHODS`, a função "rede primeiro, cache como reserva" de hoje (inclui `tmp:` e `unsentDeviceCopy`); para `getAvailableMaterials`, `searchVehicles`, `getAssets` e `searchUnits`, o comportamento de hoje.

- [ ] **Step 1: Testes que falham**
  - `sem registro devolve o método do alvo`.
  - `com registro devolve o registrado, mesmo que o alvo seja trocado depois`.
- [ ] **Step 2:** `npx jest --config jest.config.cjs services/offline/serverData.test.ts` → FAIL.
- [ ] **Step 3:** Implementar `serverData.ts` e registrar na instalação da camada.
- [ ] **Step 4:** Nos três arquivos de download, trocar as chamadas de leitura `dataService.x(...)` por `serverData(dataService).x(...)`. Gravações (`lockOrderVisitAsset`, `unlockOrderVisitAsset`) continuam em `dataService`.
- [ ] **Step 5:** `npm test` → PASS, incluindo `unitSearchOffline.test.ts` e `visitOffline.test.ts`.
- [ ] **Step 6:** Commit `refactor(offline): downloads usam leitura sem prazo`.

### Task 3: Materiais e veículos no aparelho primeiro

**Files:**
- Create: `services/offline/catalogSearch.ts`
- Modify: `services/offline/offlineLayer.ts` (blocos de `getAvailableMaterials` e `searchVehicles`)
- Test: `services/offline/catalogSearch.test.ts`

**Interfaces:**
- Consumes: `withDeadline` (Task 1); `searchMaterialsOffline`, `searchVehiclesOffline`, `materialsCatalogKey`, `vehiclesCatalogKey`.
- Produces:
  - `interface LocalSearch<T> { items: T[]; capped: boolean; savedAt: number | null }`
  - `searchCatalogFirst<T>(input: { readLocal: () => Promise<LocalSearch<T> | null>; server: () => Promise<T[]>; failureCount: () => number; deadlineMs?: number }): Promise<T[]>`
  - `readLocalMaterials(store, search, page, pageSize, providerId?): Promise<LocalSearch<any> | null>` e `readLocalVehicles(store, search, companyId?, limit?): Promise<LocalSearch<any> | null>`: `null` sem fornecedor/empresa ou sem catálogo guardado; `capped` quando o catálogo tem tamanho ≥ teto; `savedAt` lido de `meta:<chave>`.
  - `deviceCatalogDate(list: unknown): number | null`: data do catálogo quando a lista devolvida veio do aparelho (guardada em `WeakMap`); vale também para a busca sem conexão.

- [ ] **Step 1: Testes que falham** (`createMemoryStore`)
  - `achou no catálogo completo`: devolve o local; `server` não é chamado; `deviceCatalogDate` = `savedAt`.
  - `sem catálogo`: devolve o servidor; `deviceCatalogDate` = `null`.
  - `catálogo guardado vazio` e `busca local vazia`: consulta o servidor.
  - `catálogo no teto com resultados`: consulta o servidor.
  - `servidor passa do prazo` (nos dois casos acima): devolve o local, mesmo vazio.
  - `falha de rede engolida` (`failureCount` muda e `server` devolve `[]`): devolve o local.
  - `erro de rede lançado` (`failureCount` muda): devolve o local.
  - `erro de permissão` (`failureCount` igual): `rejects`.
  - `sem fornecedor` e `sem empresa`: `readLocal*` devolve `null`.
- [ ] **Step 2:** `npx jest --config jest.config.cjs services/offline/catalogSearch.test.ts` → FAIL.
- [ ] **Step 3:** Implementar `catalogSearch.ts`. Na camada: sem suporte → original; sem conexão → busca offline de hoje (marcando a data); com conexão → `searchCatalogFirst`.
- [ ] **Step 4:** Rodar o teste e `npm test` → PASS.
- [ ] **Step 5:** Commit `feat(offline): materiais e veículos buscados no aparelho primeiro`.

### Task 4: Ativos e unidades

**Files:**
- Modify: `services/offline/catalogSearch.ts`, `services/offline/offlineLayer.ts` (blocos de `getAssets` e `searchUnits`)
- Test: `services/offline/catalogSearch.test.ts`

**Interfaces:**
- Produces: `readLocalAssets(store, search, unitId?, tagId?, scope?): Promise<LocalSearch<any> | null>`: `null` quando não há `unitId`, há `tagId`, `scope` é diferente de `undefined`/`null`, ou a unidade não está baixada. `capped` com 5000 itens.
- Assinaturas dos originais: `getAssets(filter, search, unitId, unitAssetTagId, scopeClientsIds)`; `searchUnits(search, limit)`.

- [ ] **Step 1: Testes que falham**
  - `unidade baixada, sem setor nem escopo`: não chama o servidor.
  - `com setor`, `com escopo ['5']`, `escopo []`, `sem unidade`, `unidade não baixada`: `readLocalAssets` devolve `null`.
- [ ] **Step 2:** Rodar `catalogSearch.test.ts` → FAIL.
- [ ] **Step 3:** Implementar. Quando `readLocalAssets` é `null` e a conexão existe: sem setor e sem escopo → `withDeadline(servidor, searchAssetsOffline, …)`, em que lista local vazia vale como "sem cópia" (`undefined`); com setor ou escopo → servidor, sem prazo. `searchUnits` → `withDeadline(servidor, searchUnitsOffline, …)`, mesma regra para lista vazia. Falha de rede engolida ou lançada → lista local, se houver.
- [ ] **Step 4:** Incluir no teste os casos `prazo estourado sem unidade devolve ativos baixados` e `prazo estourado sem nada local espera o servidor`; rodar → PASS.
- [ ] **Step 5:** Commit `feat(offline): busca de ativos e unidades com cópia do aparelho`.

### Task 5: Data do estoque na busca de materiais

**Files:**
- Create: `services/offline/catalogStockNotice.ts`
- Modify: `views/OrderVisit/OrderVisitAsset/OrderVisitAssetMaterials.tsx` (acima da lista de resultados, perto da linha 231)
- Test: `services/offline/catalogStockNotice.test.ts`

**Interfaces:**
- Consumes: `deviceCatalogDate` (Task 3).
- Produces: `catalogStockNotice(savedAt: number | null): string | null`

- [ ] **Step 1: Testes que falham:** `null` → `null`; um instante fixo → texto que começa com `Estoque do aparelho, baixado em ` e contém a data e a hora de São Paulo.
- [ ] **Step 2:** Rodar o teste → FAIL.
- [ ] **Step 3:** Implementar com `formatDateInBrazil(savedAt, 'dateTime', 'pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })` e exibir o texto em linha discreta sobre os resultados.
- [ ] **Step 4:** Rodar o teste e `npm test` → PASS.
- [ ] **Step 5:** Commit `feat(visitas): mostra a data do estoque quando vem do aparelho`.

### Task 6: Prazo curto nos dados vivos

**Files:**
- Create: `services/offline/liveRead.ts`
- Modify: `services/offline/offlineLayer.ts`, `services/offline/readCache.ts`
- Test: `services/offline/liveRead.test.ts`

**Interfaces:**
- Consumes: `withDeadline`, `cachedRead`, `readCached`, `registerServerMethod`.
- Produces:
  - `ReadCacheDeps.shouldStore?: () => boolean`: consultado em `cachedRead` antes de gravar.
  - `markDeviceWrite(): void`
  - `liveRead<T>(deps: ReadCacheDeps, method: string, args: unknown[], fetcher: () => Promise<T>, hasPending: () => boolean, deadlineMs?: number): Promise<T>`
  - `usesDeadline(method: string): boolean`: `false` para as listas abaixo, `true` para as demais.

```ts
// Regra 3 (entrega 3) e regra 5 do desenho: seguem como hoje.
const KEEP_AS_TODAY = [
    'getActivitiesByOrderType', 'getMaintenancePlans', 'getMaintenancePlanSections',
    'getMaintenancePlanSectionActivities', 'getAssetStatuses', 'getAssetPriorities',
    'getContractServices', 'getUsers', 'getCompanyJobs', 'getUserCompanyJobs',
    'getSuspendedReasons', 'getOrderCauseReasons', 'getCauseReasons',
    'getTeams', 'getTeamsByCompany', 'getTeamsByDepartment',
    'getUserPermissions', 'getContractManagers', 'isUserContractManager',
    'getContractEvaluationRequirements', 'getVisitEvaluations', 'getOrderVisitApprovalJobs',
];
```

- [ ] **Step 1: Testes que falham**
  - `servidor lento com cópia`: devolve a cópia em 2000 ms; quando o servidor responde, o cache fica com o valor novo.
  - `gravação durante a leitura atrasada`: `markDeviceWrite()` antes de o servidor responder → cache não muda.
  - `operação pendente` (`hasPending` = `true` na resposta atrasada) → cache não muda.
  - `resposta no prazo com gravação no meio`: grava no cache, como hoje.
  - `sem cópia`: espera o servidor.
  - `sem conexão`: igual a `cachedRead`.
  - `erro de permissão no prazo`: `rejects`.
  - `usesDeadline('getOrderVisitAssets')` = `true`; `usesDeadline('getUserPermissions')` e `usesDeadline('getUsers')` = `false`.
- [ ] **Step 2:** `npx jest --config jest.config.cjs services/offline/liveRead.test.ts` → FAIL.
- [ ] **Step 3:** Implementar `liveRead.ts` (contador de gravações do módulo; `shouldStore` só recusa quando o prazo já passou e houve gravação ou há pendência).
- [ ] **Step 4:** Na camada: chamar `markDeviceWrite()` no início e no fim de toda gravação de `OFFLINE_WRITE_METHODS`; em leituras com `usesDeadline(name)`, trocar `cachedRead` por `liveRead`, com `hasPending` baseado em `DEVICE_FIRST_READS` e `hasUnsentForScope`. O método registrado em `serverData` continua sem prazo. O tratamento de `OfflineCacheMissError` não muda.
- [ ] **Step 5:** Rodar o teste, depois `npx tsc --noEmit && npm test && npm run lint:eslint` → PASS.
- [ ] **Step 6:** Commit `feat(offline): dados da visita não esperam mais que 2 s quando há cópia`.

### Task 7: Documentação e teste no aparelho

**Files:**
- Modify: `docs/OFFLINE_MODO_CAMPO.md` (seção "Arquitetura": regras de leitura), `docs/superpowers/specs/2026-12-03-leitura-aparelho-primeiro-design.md` (status das entregas 1 e 2)

- [ ] **Step 1:** Atualizar os dois documentos.
- [ ] **Step 2:** Roteiro no APK com rede limitada, a executar pelo usuário: abrir visita preparada; buscar material, veículo e ativo; incluir material com a rede lenta e reabrir a tela; preparar para campo com a rede lenta; trocar ativo (Review Focus 4). Anotar se os 2 s precisam de ajuste.
- [ ] **Step 3:** Commit `docs(offline): leitura no aparelho primeiro`.
