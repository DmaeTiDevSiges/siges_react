# Localização das posições da unidade — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cadastrar latitude/longitude em cada posição (`cfg_units_assets_tags`) e mostrá-las, com a disponibilidade atual, no mapa de disponibilidade.

**Architecture:** Duas colunas opcionais na tabela. O formulário do setor ganha um componente de mapa próprio. O painel busca as coordenadas direto na tabela, junta por id e entrega ao `UnitsAvailabilityMap` marcadores calculados por funções puras.

**Tech Stack:** React 19, TypeScript, Leaflet 1.9, Supabase (PostgREST), Jest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-04-localizacao-posicao-unidade-design.md`

## Global Constraints

- Código, comentários e textos de tela em pt-BR; imports relativos no app (`@/` só em testes).
- Migration aplicada manualmente pelo usuário no SQL Editor, **antes** de publicar o app (sem as colunas, salvar setor falha).
- Não alterar a view `v_units_assets_tags`, o cálculo de distância do informe nem o `UnitForm`.
- Sem captura offline, sem herança da coordenada da unidade, sem preenchimento das posições existentes.
- Datas, se houver, via `utils/formatters.ts`; horário de gravação via `getBrazilTimestamp()`.
- Verificação antes de cada commit: `npx tsc --noEmit && npm test && npm run lint:eslint`.

## Review Focus

- Coordenada `null`, `''` ou só uma das duas: nunca vira ponto (0, 0). Coordenada `0` válida é aceita. (Tarefa 2)
- Nome de posição com `<` ou `&`: aparece como texto no mapa, sem virar HTML. (Tarefa 5)
- Atualização em tempo real com unidade expandida: troca o polegar sem mexer no zoom. (Tarefa 5)
- Consulta de coordenadas falha (migration ausente, sem rede): o painel carrega normalmente, sem marcadores de posição. (Tarefa 4)
- Editar um setor sem tocar no mapa: a localização salva permanece; setor sem localização continua sem. (Tarefa 3)

---

### Task 1: Migration

**Files:**
- Create: `dev/supabase/migrations/20261223_add_units_assets_tags_location.sql`
- Create: `dev/supabase/migrations/20261223_add_units_assets_tags_location_DOWN.sql`
- Create: `dev/supabase/migrations/20261223_add_units_assets_tags_location_TESTE.sql`

**Interfaces:**
- Produces: colunas `cfg_units_assets_tags.latitude` e `.longitude` (`double precision`, nulas).

- [ ] **Step 1: Escrever a migration** (ler antes `docs/agents/migrations-supabase.md`), idempotente:
  - `ADD COLUMN IF NOT EXISTS latitude double precision`, idem `longitude`.
  - Constraint `cfg_units_assets_tags_location_check`: `(latitude IS NULL AND longitude IS NULL) OR (latitude IS NOT NULL AND longitude IS NOT NULL AND latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180)`.
  - `NOTIFY pgrst, 'reload schema';`
- [ ] **Step 2: DOWN** remove a constraint e as duas colunas.
- [ ] **Step 3: TESTE** no formato de `20261222_add_contract_discount_factors_TESTE.sql` (transação desfeita, aviso `TESTE OK`): aceita par válido e par nulo; rejeita só latitude, latitude 91 e longitude -181.
- [ ] **Step 4: Commit** `feat(unidades): colunas de localização nas posições`
- [ ] **Step 5: Pedir ao usuário** que aplique a migration e rode o TESTE. Esperado: `TESTE OK`. As tarefas seguintes podem avançar com mocks.

### Task 2: Coordenadas e serviço de gravação

**Files:**
- Create: `utils/geo.ts`, `utils/geo.test.ts`
- Modify: `services/assets/assetTagsService.ts` (`createUnitAssetTag`, `updateUnitAssetTag`)
- Test: `services/assets/assetTagsService.location.test.ts`

**Interfaces:**
- Produces:
  - `interface Coords { latitude: number; longitude: number }`
  - `toCoords(latitude: unknown, longitude: unknown): Coords | null`
  - `externalMapUrl(c: Coords): string` → `https://www.google.com/maps/search/?api=1&query=<lat>,<lng>`
  - `createUnitAssetTag` e `updateUnitAssetTag` aceitam `latitude?: number | null; longitude?: number | null`.

- [ ] **Step 1: Testes que falham**

```ts
// utils/geo.test.ts
expect(toCoords(-29.9, '-51.1')).toEqual({ latitude: -29.9, longitude: -51.1 });
expect(toCoords(0, 0)).toEqual({ latitude: 0, longitude: 0 });
for (const [a, b] of [[null, null], ['', ''], [-29.9, null], [undefined, -51], ['x', 1], [91, 0], [0, 181]])
    expect(toCoords(a, b)).toBeNull();
expect(externalMapUrl({ latitude: -29.9, longitude: -51.1 }))
    .toBe('https://www.google.com/maps/search/?api=1&query=-29.9,-51.1');
```

No teste do serviço (mock de `../core/supabase` capturando o objeto de `insert`/`update`):
- `create grava latitude e longitude`: payload `{ latitude: -29.9, longitude: -51.1 }` chega igual; zero continua `0`.
- `create sem localização grava null nas duas`.
- `update com null remove`: `{ latitude: null, longitude: null }` chega como `null`.
- `update sem os campos não os envia`: objeto não tem as chaves `latitude`/`longitude`.

- [ ] **Step 2:** `npx jest --config jest.config.cjs utils/geo.test.ts services/assets/assetTagsService.location.test.ts` → FAIL.
- [ ] **Step 3: Implementar.** No insert usar `??` (não `||`); no update, o padrão `!== undefined` já usado. O proxy do `dataService` herda os tipos.
- [ ] **Step 4:** mesmo comando → PASS.
- [ ] **Step 5: Commit** `feat(unidades): serviço grava localização das posições`

### Task 3: Cadastro com mapa e atalho na lista

**Files:**
- Create: `components/units/UnitPositionMap.tsx`, `components/units/UnitPositionMap.test.tsx`
- Modify: `views/Units/UnitAssetTagForm.tsx`, `views/Settings/Clients/Units/UnitView.tsx`
- Test: `views/Units/UnitAssetTagForm.location.test.tsx`, `views/Settings/Clients/Units/UnitView.tabs.test.tsx`

**Interfaces:**
- Consumes: `Coords`, `toCoords`, `externalMapUrl`; `getCurrentPosition`, `CurrentPositionError`, `CURRENT_POSITION_MESSAGES` (`services/core/currentPositionService`).
- Produces:
  - `UnitPositionMap: React.FC<{ value: Coords | null; fallbackCenter: Coords | null; onChange: (c: Coords | null) => void }>`
  - `UnitAssetTagForm` ganha a prop `unitCenter?: Coords | null`; `SectorData` ganha `latitude?: number | null; longitude?: number | null`.

- [ ] **Step 1: Testes do componente** (com `jest.mock('leaflet')` e mock do serviço de posição):
  - `sem valor não cria marcador nem chama onChange`.
  - `toque no mapa marca o ponto`: disparar o `click` registrado com `{ latlng: { lat: 1, lng: 2 } }` → `onChange({ latitude: 1, longitude: 2 })`.
  - `arrastar o marcador atualiza`.
  - `"Usar minha localização" chama onChange com o GPS`.
  - `GPS negado mostra o aviso e não chama onChange`: `toast.error(CURRENT_POSITION_MESSAGES.permission_denied)`.
  - `"Remover" só aparece com valor e chama onChange(null)`.
- [ ] **Step 2: Testes do formulário** (mock de `dataService` e de `UnitPositionMap`):
  - `incluir sem marcar envia latitude e longitude null`.
  - `editar sem tocar no mapa mantém a localização salva`.
  - `remover envia null`.
  - `abrir outro setor sem localização não herda a anterior`.
- [ ] **Step 3: Teste da lista:** com `getUnitAssetTags` e `getUnitAssetTagsItems` devolvendo um setor com uma posição localizada e outra sem, existe exatamente um botão `Abrir no mapa`; o clique chama `window.open(externalMapUrl(...), '_blank', 'noopener')`.
- [ ] **Step 4:** `npx jest --config jest.config.cjs UnitPositionMap UnitAssetTagForm.location UnitView.tabs` → FAIL.
- [ ] **Step 5: Implementar `UnitPositionMap`.** Basear no mapa do `UnitForm.tsx` (camadas ruas/satélite, `invalidateSize` atrasado por estar em modal, limpeza no unmount). Centro: `value`, senão `fallbackCenter`, senão `{-29.98, -51.18}`. Altura ~256px, botões `type="button"`. Mostrar `LAT`/`LON` com 6 casas ou `Sem localização`.
- [ ] **Step 6: Integrar** no formulário (seção "Localização", estado `location: Coords | null`, carregado em `loadSectorData` com `toCoords`, zerado em `resetForm`; payload sempre com as duas chaves). Em `UnitView`, passar `unitCenter={toCoords(unit.latitude, unit.longitude)}` e adicionar o botão (ícone `location_on`, `title="Abrir no mapa"`) junto das ações do card, com `stopPropagation`.
- [ ] **Step 7:** mesmo comando → PASS; rodar a verificação completa.
- [ ] **Step 8: Commit** `feat(unidades): marcar localização da posição no cadastro do setor`

### Task 4: Dados do painel

**Files:**
- Modify: `services/assets/assetsService.ts` (`getUnitsAssetsTagsDashboard`), `utils/unitsAssetsTagsDashboard.ts` (`computeUnitsRows`)
- Create: `utils/positionMarkers.ts`, `utils/positionMarkers.test.ts`
- Test: `services/assets/assetsService.dashboardLocation.test.ts`, `utils/unitsAssetsTagsDashboard.test.ts`

**Interfaces:**
- Consumes: `Coords`, `toCoords`.
- Produces:
  - Linhas do painel com `position_latitude` e `position_longitude` (nomes distintos das coordenadas da unidade).
  - Cada item de `unit.assets` ganha `location: Coords | null`.
  - `interface PositionMarker extends Coords { id: string; unitId: number; label: string; isAvailable: boolean }`
  - `buildPositionMarkers(units: any[], selectedUnitId: number | null, showAll: boolean): PositionMarker[]`
  - `hasLocatedPositions(units: any[]): boolean`

- [ ] **Step 1: Testes que falham**
  - Serviço: `junta as coordenadas pelo id`; `falha na consulta de coordenadas não derruba o painel` (devolve as linhas, sem coordenadas).
  - `computeUnitsRows`: asset recebe `location`; sem coordenada → `null`.
  - Marcadores: `sem seleção e sem "todas" → []`; `só a unidade selecionada`; `"todas" inclui todas as unidades recebidas`; `ignora posição inativa ou sem location`; `isAvailable é !!asset.isAvailable` (nunca informada = `false`, como no card); `label é asset.description`; `hasLocatedPositions` falso quando só há inativas.
- [ ] **Step 2:** `npx jest --config jest.config.cjs dashboardLocation positionMarkers unitsAssetsTagsDashboard` → FAIL.
- [ ] **Step 3: Implementar.** Consulta extra: `from('cfg_units_assets_tags').select('id, latitude, longitude').in('unit_id', unitIds).not('latitude', 'is', null)`; erro retornado ou lançado → `console.warn` e segue. O setor já vem filtrado por `computeUnitsRows`.
- [ ] **Step 4:** mesmo comando → PASS.
- [ ] **Step 5: Commit** `feat(disponibilidade): painel recebe a localização das posições`

### Task 5: Marcadores no mapa de disponibilidade

**Files:**
- Modify: `views/Dashboards/components/UnitsAvailabilityMap.tsx`, `views/Dashboards/DashboardUnitsAssetsTags.tsx` (as duas instâncias do mapa: tela cheia e embutida)
- Test: `views/Dashboards/components/UnitsAvailabilityMap.test.tsx`

**Interfaces:**
- Consumes: `PositionMarker`, `buildPositionMarkers`, `hasLocatedPositions`.
- Produces: novas props opcionais do `UnitsAvailabilityMap`:
  `selectedUnitId?: number | null; positions?: PositionMarker[]; onPositionClick?: (positionId: string) => void; showAllPositions?: boolean; onToggleAllPositions?: () => void` (sem `onToggleAllPositions`, o botão não aparece).

- [ ] **Step 1: Testes que falham** (`jest.mock('leaflet')` registrando marcadores, `setView` e `fitBounds`):
  - `polegar`: disponível → HTML contém `thumb_up` e `bg-emerald-500`; indisponível → `thumb_down` e `bg-rose-500`.
  - `nome com HTML vira texto`: label `<img src=x>` chega ao tooltip como `HTMLElement` cujo `textContent` é o próprio label.
  - `clique no polegar chama onPositionClick(id)`.
  - `enquadra unidade selecionada + posições`; com "todas", enquadra unidades + posições.
  - `mudar só a disponibilidade não chama fitBounds nem setView`, inclusive quando `units` é recriado com unidade selecionada ou "todas" ligado.
  - `positions vazio remove os marcadores de posição`.
  - `clicar na unidade já selecionada não aproxima de novo`.
  - `botão alterna os textos "Mostrar todas as posições" / "Esconder todas"` e chama `onToggleAllPositions`.
- [ ] **Step 2:** `npx jest --config jest.config.cjs UnitsAvailabilityMap` → FAIL.
- [ ] **Step 3: Implementar no mapa.**
  - Efeito próprio para os marcadores de posição (não recriar os das unidades), `zIndexOffset` acima das unidades.
  - Reenquadrar só quando mudar a chave `selectedUnitId + showAll + ids ordenados das posições`.
  - O `fitBounds` do efeito de `units` não roda com unidade selecionada ou "todas" ligado.
  - Clique na unidade: `setView(..., 19)` só quando ela não é a selecionada e não há posições a enquadrar nem "todas"; ler esses valores por ref.
  - Tooltip com o nome: permanente na unidade expandida, só ao passar o mouse com "todas" (para não poluir).
  - Botão no canto superior direito, abaixo dos botões de tela cheia/fechar (`top-20`).
- [ ] **Step 4: Ligar no painel.**
  - `onUnitClick`: `setSelectedUnitIdFromMap(prev => prev === id ? null : id)`, mantendo o haptics. Fechar o cartão continua zerando a seleção.
  - Estado `showAllPositions` (inicia `false`, não persiste).
  - Unidades do mapa: o mesmo filtro atual, em uma constante memorizada.
  - `positions = buildPositionMarkers(mapUnits, selectedUnitIdFromMap, showAllPositions)`.
  - Alternar para "esconder" zera `showAllPositions` **e** `selectedUnitIdFromMap`.
  - `onToggleAllPositions` só quando `hasLocatedPositions(mapUnits)`.
  - `onPositionClick`: achar o asset pelo id em `mapUnits` e chamar `setSelectedAssetForModal(asset)`.
  - Na tela cheia, conferir que o modal do asset abre acima do mapa (`z-8000`); se hoje o card já o abre, nada a fazer.
- [ ] **Step 5:** teste do mapa → PASS; verificação completa.
- [ ] **Step 6: Conferência manual** (`npm run dev`, com a migration aplicada): marcar duas posições; no mapa, expandir e recolher a unidade, mostrar e esconder todas, trocar de setor, informar disponibilidade e ver o polegar mudar sem perder o zoom; repetir na tela cheia e em tela de celular.
- [ ] **Step 7: Commit** `feat(disponibilidade): posições localizadas no mapa com status atual`
