# Histórico Diário das Disponibilidades — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** mostrar o % de disponibilidade por dia, por setor e unidade, com detalhe do dia e exportação.

**Architecture:** uma tabela guarda cada mudança de peso; uma função SQL reconstrói a situação de cada ativo no fim de cada dia a partir de `assets_available`. Um utilitário puro em TypeScript calcula percentuais, e a tela abre dentro do painel de Disponibilidade.

**Tech Stack:** PostgreSQL (Supabase), React 19, TypeScript, TanStack Query, @react-pdf/renderer, Jest.

**Spec:** `docs/superpowers/specs/2026-12-26-historico-diario-disponibilidade-design.md`

## Global Constraints
- Trabalhar na branch `feat/historico-disponibilidade`, criada a partir de `main`. Não incluir `public/app_version.txt` nem `docs/FLUXO_ORCAMENTOS_OS.md` nos commits.
- Textos em português; código e identificadores em inglês; imports relativos.
- Nenhuma query em `dataService.ts`: só proxy tipado. Leitura por `useQuery`; `networkMode` inalterado.
- Datas da tela por `formatDateInBrazil`; no SQL, `timezone('America/Sao_Paulo', now())`.
- PDF por `PDFButton`, seletores por `components/ui/Select` com `pill`, mês por `MonthStepper`.
- Sem biblioteca de gráfico nova: SVG próprio. Sem cor fixa e sem texto ≤ 10 px (`lint:design`).
- Migration aplicada manualmente pelo usuário **antes** de publicar o app; depois, reiniciar o container `rest` no Portainer.
- Confirmar que o número `20261286` continua livre antes de criar os arquivos.

## Review Focus
1. Dois informes no mesmo horário → vale o de maior `id`, sem duplicar o ativo (Task 1).
2. Informe antigo sem `unit_asset_tag_id` → é encontrado por unidade + setor + posição (Task 1).
3. Mês inteiro antes do primeiro informe → "Sem dados", nunca 0% (Tasks 2 e 3).
4. Pesos que somam mais de 100% ou são zero → resultado entre 0 e 100, sem `NaN` (Task 2).
5. Falha de rede ou de permissão → erro com "Tentar novamente", não tabela vazia (Task 3).

---

### Task 1: Banco

**Files:**
- Create: `dev/supabase/migrations/20261286_units_assets_tags_daily_availability.sql`
- Create: `dev/supabase/migrations/20261286_units_assets_tags_daily_availability_DOWN.sql`
- Test: `dev/supabase/migrations/20261286_units_assets_tags_daily_availability_TESTE.sql`

**Interfaces — Produces:**
- Tabela `public.logs_units_assets_tags_rates(id bigint identity PK, unit_asset_tag_id bigint FK ON DELETE CASCADE, valid_from timestamp, asset_available_rate numeric, is_countable boolean)`.
- `public.fn_units_assets_tags_daily_availability(p_system_parent_id bigint, p_asset_tag_id bigint, p_month date) RETURNS jsonb`, `STABLE SECURITY INVOKER`. Array, um item por ativo:
  `{id, unit_id, unit_description, unit_type_parent_id, tag_sub_description, days: [{day, is_available, rate, is_countable, reported_at, is_estimated, since, reason, comments}]}`. `is_available` e `reported_at` nulos = sem dados.

- [ ] **Step 1: Conferir o banco vivo.** Entregar ao usuário, para o SQL Editor, e aguardar o resultado:

```sql
SELECT count(*) AS total,
       count(*) FILTER (WHERE unit_asset_tag_id IS NULL) AS sem_vinculo,
       min(reported_at) AS primeiro
FROM public.assets_available;
SELECT count(*) AS chaves_repetidas FROM (
  SELECT 1 FROM public.cfg_units_assets_tags WHERE is_deleted IS NOT TRUE
  GROUP BY unit_id, asset_tag_id, asset_tag_sub_id HAVING count(*) > 1) d;
```

Se `sem_vinculo` e `chaves_repetidas` forem ambos maiores que zero, os informes sem vínculo dessas chaves são ambíguos: não atribuí-los a nenhum ativo.

- [ ] **Step 2: Escrever o teste SQL**, em `BEGIN … ROLLBACK`, com os auxiliares `pg_temp.confere/recusa/entra` da `20261266_…_TESTE.sql`. Inserir ativos e informes próprios e conferir, terminando em `TESTE OK`:
  - disponível no dia 1 e indisponível no dia 3 → dia 2 `true`, com `reported_at` do dia 1; dias 3 e 4 `false`; `since` do dia 4 = informe do dia 3;
  - antes do primeiro informe → `is_available` nulo;
  - dois informes no mesmo horário → vale o de maior `id`;
  - informe sem vínculo → encontrado pela chave;
  - informe com data passada inserido depois → muda o dia correspondente;
  - peso alterado de 0,5 para 0,8 → nova versão gravada; dia anterior à primeira versão usa 0,5 com `is_estimated = true`;
  - mês atual termina hoje; mês futuro devolve `days` vazio;
  - usuário sem `dashboard_units_assets_tags` → recusado com `Sem permissão`.

- [ ] **Step 3: Escrever a migration**, idempotente, em uma transação:
  - tabela, com índice `(unit_asset_tag_id, valid_from DESC, id DESC)`; RLS só com `SELECT` para `authenticated` quando o ativo for visível em `cfg_units_assets_tags`; sem escrita pelo app;
  - carga inicial: uma versão por ativo, com `valid_from` = agora, só para quem ainda não tem versão;
  - trigger `AFTER INSERT OR UPDATE OF asset_available_rate, is_deleted` em `cfg_units_assets_tags`, com função `SECURITY DEFINER` e `search_path = public, pg_temp`. Grava somente quando um dos valores muda (`IS DISTINCT FROM`). `is_countable = is_deleted IS NOT TRUE`. Ativo inativo continua contando, como no painel;
  - índice em `assets_available (unit_asset_tag_id, reported_at DESC, id DESC)`;
  - função: verifica `fc_has_route_permission('dashboard_units_assets_tags', 'view')`; filtra `units.status_id = 3` e não excluídas; ignora informes excluídos ou com `is_available` nulo; `REVOKE` de `PUBLIC, anon`, `GRANT` a `authenticated`.

  Núcleo da função, por ativo `n` e dia `d`, com `ts = LEAST(d + 1 dia − 1 microssegundo, agora)`:
  - situação: último informe com `reported_at <= ts`, por `reported_at DESC, id DESC`;
  - `since`, se indisponível: menor `reported_at` entre os informes indisponíveis posteriores ao último disponível até `ts`;
  - peso: última versão com `valid_from <= ts`; se não houver, a primeira versão, com `is_estimated = true`.

- [ ] **Step 4: Escrever o DOWN:** remove função, trigger, função do trigger, índice e tabela; avisa no cabeçalho que o histórico de pesos é perdido.
- [ ] **Step 5: Commit** — `feat(disponibilidade): histórico diário no banco`.
- [ ] **Step 6: Aplicação pelo usuário**, um passo por vez: migration → TESTE (esperado `TESTE OK`) → reiniciar `rest`. Medir a função no maior setor com `EXPLAIN ANALYZE`; esperado abaixo de 1 s.

### Task 2: Cálculo e serviço

**Files:**
- Create: `utils/dailyAvailability.ts`, `services/assets/dailyAvailabilityService.ts`
- Modify: `services/dataService.ts`, `types/index.ts`
- Test: `utils/dailyAvailability.test.ts`, `services/assets/dailyAvailabilityService.test.ts`

**Interfaces:**
- Consumes: a função da Task 1.
- Produces, em `types/index.ts`:
  - `DailyAvailabilityDay { day: string; isAvailable: boolean | null; rate: number; isCountable: boolean; reportedAt: string | null; isEstimated: boolean; since: string | null; reason: string | null; comments: string | null }`
  - `DailyAvailabilityAsset { id: string; unitId: string; unitDescription: string; unitTypeParentId: string | null; subDescription: string; days: DailyAvailabilityDay[] }`
- Produces, em `utils/dailyAvailability.ts`:
  - `DailyCell { day: string; percentage: number | null; isCarried: boolean; isEstimated: boolean; isPartial: boolean }`
  - `DailyUnitRow { unitId: string; description: string; cells: DailyCell[]; average: number | null }`
  - `DailySummary { days: DailyCell[]; units: DailyUnitRow[]; average: number | null; worst: { day: string; percentage: number } | null }`
  - `buildDailySummary(assets: DailyAvailabilityAsset[], today: string): DailySummary`
  - `getUnavailableAssets(assets: DailyAvailabilityAsset[], day: string, unitId?: string): { asset: DailyAvailabilityAsset; info: DailyAvailabilityDay }[]`
- Produces: `dataService.getDailyAvailability(systemParentId: string, assetTagId: string, month: string): Promise<DailyAvailabilityAsset[]>`, com `month` no formato `2026-12`.

- [ ] **Step 1: Escrever os testes do cálculo**, com um construtor local de ativos:
  - pesos 0,5 e 0,5, um indisponível → `50`; três de 0,5 disponíveis → `100`; pesos zero → `0`, nunca `NaN`;
  - ativo de 0,5 disponível e outro de 0,5 sem dados → `100`; todos sem dados → `null`;
  - `isCountable: false` → fora da conta;
  - unidades com 100, 50 e `null` → setor `75`;
  - dias 80, 60, 60 → média `67` (arredondada), pior dia = o primeiro 60; mês sem dados → `average` e `worst` nulos;
  - `isCarried` quando nenhum ativo da unidade tem `reportedAt` naquele dia; `isPartial` só em `today`;
  - lista vazia → resumo vazio;
  - unidades em ordem alfabética pt-BR;
  - `getUnavailableAssets` devolve só indisponíveis que contam, filtrando a unidade.
- [ ] **Step 2:** `npx jest --config jest.config.cjs utils/dailyAvailability.test.ts` → FALHA (módulo ausente).
- [ ] **Step 3: Implementar o cálculo.** Calcular com valores inteiros sem arredondar e arredondar só na saída. Rodar de novo → PASSA.
- [ ] **Step 4: Escrever os testes do serviço:** chama a RPC com `{ p_system_parent_id: 9, p_asset_tag_id: 3, p_month: '2026-12-01' }`, converte snake_case e **lança** quando há `error`.
- [ ] **Step 5: Implementar o serviço e o proxy** no formato do `CLAUDE.md`. Rodar os dois arquivos → PASSA.
- [ ] **Step 6: Commit** — `feat(disponibilidade): cálculo do histórico diário`.

### Task 3: Tela

**Files:**
- Create: `views/Dashboards/components/AvailabilityDailyHistory.tsx`, `views/Dashboards/components/DailyAvailabilityChart.tsx`, `views/Dashboards/components/DailyAvailabilityDayModal.tsx`
- Modify: `views/Dashboards/DashboardUnitsAssetsTags.tsx` (botão ao lado da ordenação; alternância da tela)
- Test: `views/Dashboards/components/AvailabilityDailyHistory.test.tsx`

**Interfaces:**
- Consumes: Task 2.
- Produces: `AvailabilityDailyHistory({ systemParentId: string; sectors: { id: string; name: string }[]; initialSectorId: string; unitTypeIds: string[]; onClose: () => void })`; `DailyAvailabilityChart({ days: DailyCell[]; onSelectDay: (day: string) => void })`; `DailyAvailabilityDayModal({ day: string | null; assets: DailyAvailabilityAsset[]; unitId?: string; onClose: () => void })`.

- [ ] **Step 1: Escrever os testes da tela**, simulando `dataService`:
  - mostra "Média do mês", "Pior dia" e uma linha por unidade;
  - trocar mês ou setor chama `getDailyAvailability` com os novos valores;
  - tocar em um dia abre o detalhe com ativo, "desde" e motivo; sem ativos parados → "Nenhum ativo indisponível neste dia";
  - dia repetido, estimado e parcial têm marca e texto acessível; célula sem dados mostra "–";
  - mês sem dados → "Sem dados neste mês";
  - erro → mensagem e "Tentar novamente", que refaz a consulta;
  - `unitTypeIds` e a unidade escolhida restringem linhas, gráfico e resumo.
- [ ] **Step 2:** `npx jest --config jest.config.cjs views/Dashboards/components/AvailabilityDailyHistory.test.tsx` → FALHA.
- [ ] **Step 3: Implementar.** `useQuery` com chave `['daily-availability', systemParentId, sectorId, month]`. `MonthStepper` com `max` no mês atual. Tabela com primeira coluna fixa e rolagem horizontal; células são botões. Gráfico SVG de 0 a 100%, interrompido nos dias sem dados. Legenda e a linha: "Percentual pelo peso de cada ativo no fim do dia; pode diferir do cartão do painel."
- [ ] **Step 4: Ligar ao painel.** Botão "Histórico" visível fora do modo mapa em tela cheia. O histórico substitui o conteúdo do painel, preservando filtros; `useBackToClose` fecha. Setores e ids saem de `rawData` (`asset_tag_id`, `tag_description`).
- [ ] **Step 5:** rodar o teste → PASSA; conferir no navegador nos dois estilos, claro/escuro, a 375 px e em desktop.
- [ ] **Step 6: Commit** — `feat(disponibilidade): tela de histórico diário`.

### Task 4: Exportação e fechamento

**Files:**
- Create: `components/reports/DailyAvailabilityDocument.tsx`, `utils/dailyAvailabilityExport.ts`
- Modify: `views/Dashboards/components/AvailabilityDailyHistory.tsx`, `dev/docs_project/DISPONIBILIDADE_ATIVOS.md`
- Test: `utils/dailyAvailabilityExport.test.ts`, `views/Dashboards/components/AvailabilityDailyHistory.test.tsx`

**Interfaces:**
- Consumes: `DailySummary`.
- Produces: `buildDailyExcelRows(summary: DailySummary): Record<string, string | number>[]`; `DailyAvailabilityDocument({ summary: DailySummary; sectorName: string; monthLabel: string; logoBase64?: string })`.

- [ ] **Step 1: Escrever os testes:** colunas `Unidade`, `01`…`31` conforme o mês, `Média`; última linha `Setor`; sem dados = `''`; percentuais numéricos. Na tela, PDF e Excel ficam desabilitados sem dados e usam o recorte filtrado.
- [ ] **Step 2:** rodar os dois arquivos → FALHA.
- [ ] **Step 3: Implementar.** PDF A4 paisagem com cabeçalho repetido, resumo e legenda (repetido, estimado, parcial), seguindo `TeamShiftsCalendarDocument`. Excel por `ExcelExportUtils.exportToExcel`. Arquivo: `Disponibilidade_Diaria_<setor>_<AAAA-MM>`.
- [ ] **Step 4:** rodar → PASSA; abrir um PDF de mês com 31 dias e conferir que nada é cortado.
- [ ] **Step 5:** documentar as regras e os limites do design em `DISPONIBILIDADE_ATIVOS.md`.
- [ ] **Step 6:** `npm run lint && npm test && npm run lint:eslint` → tudo passa.
- [ ] **Step 7: Commit** — `feat(disponibilidade): exporta histórico diário`.
