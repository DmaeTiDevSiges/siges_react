# Sincronização por versões — Entrega 1 (infraestrutura + disponibilidade) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A base de disponibilidade offline só é baixada de novo quando algo mudou, e só nas unidades que mudaram.

**Architecture:** Tabela `offline_data_versions` mantida por gatilhos no banco e lida por uma função RPC. No app, uma função pura decide entre nada, unidades, situação completa ou base completa; `offlineAutoSync` executa a decisão. Sem a migration, vale o comportamento atual.

**Tech Stack:** PostgreSQL/Supabase self-hosted, TypeScript, Jest (ts-jest).

**Spec:** `docs/PLANO_SINCRONIZACAO_OFFLINE_VERSOES.md`. Visitas (entrega 2) e apoio/pesquisa/clientes (entrega 3) terão planos próprios.

## Global Constraints

- Responder, comentar e documentar em português (pt-BR). Imports relativos no app.
- Migration aplicada manualmente pelo usuário no SQL Editor; idempotente; com `_DOWN` e `_TESTE`. Banco vivo é a fonte da verdade.
- `fn_offline_change_versions` (20261122) não é alterada: APKs instalados continuam usando.
- `dataService.ts` é só fachada: método novo vai no serviço, com proxy `nome: (...args: Parameters<typeof svc.nome>): ReturnType<typeof svc.nome> => svc.nome(...args)`.
- Garantia: base completa após **7 dias** mesmo sem mudança de versão.
- Sem a migration: base completa a cada 6 h e situação ao reconectar, como hoje.
- Timestamp em SQL: `timezone('America/Sao_Paulo', now())`.
- Verificação antes de cada commit: `npx tsc --noEmit && npm test && npm run lint:eslint`.
- Não incluir no commit `views/OrderVisit/OrderVisitAsset/OrderVisitAssetReport.tsx` (alteração alheia já pendente).

**Diferença em relação ao desenho:** a função nova chama-se `fn_offline_data_versions(p_groups text[])`, e não `fn_offline_change_versions_v2`, porque não repete os parâmetros nem o retorno da atual.

## Review Focus

- Informe gravado enquanto o aparelho baixa: guarda-se a versão lida **antes** do download, para baixar de novo na rodada seguinte (Task 3).
- Falha ao baixar uma unidade: a versão dela não é gravada e as demais são (Task 3).
- Unidade que ficou sem setores (resposta vazia): não pode repetir a falha para sempre; cai na atualização completa da situação (Task 3).
- Base local apagada com versões ainda salvas: baixa completa (Task 2).
- `users.last_online` e afins mudam o tempo todo: não podem mudar a versão dos cadastros (Task 1, teste SQL).

---

### Task 1: Migration das versões

**Files:**
- Create: `dev/supabase/migrations/20261221_create_offline_data_versions.sql`
- Create: `dev/supabase/migrations/20261221_create_offline_data_versions_DOWN.sql`
- Create: `dev/supabase/migrations/20261221_create_offline_data_versions_TESTE.sql`

**Interfaces:**
- Produces: RPC `fn_offline_data_versions(p_groups text[]) returns jsonb`, formato `{"disp_cadastros":{"0":"12"},"disp_unidade":{"13":"4","14":"1"}}`. Grupo sem registro não aparece. Versões como texto.

- [ ] **Step 1: Ler `docs/agents/migrations-supabase.md` e carregar o skill `supabase:supabase-postgres-best-practices`.**

- [ ] **Step 2: Conferir o banco vivo** (MCP `supabase-ro`, ver `docs/SUPABASE_MCP_LEITURA.md`; sem ele, pedir ao usuário que rode)

Obter `pg_get_viewdef` de `v_units`, `v_units_assets_tags` e `v_companies`; colunas das tabelas listadas abaixo; e as rotinas que gravam em lote nelas (`pg_proc.prosrc`, `cron.job` se existir).
Resultado esperado: toda tabela lida pelas três views está num dos grupos. Tabela extra encontrada entra em `disp_cadastros`.

- [ ] **Step 3: Escrever o teste SQL** no padrão de `20261208_add_companies_jobs_TESTE.sql` (bloco `DO`, termina sempre em erro, sucesso = `TESTE OK`). Casos:
  1. `UPDATE` de um setor: `disp_unidade[unit_id]` aumenta; outra unidade não muda.
  2. Troca de `unit_id` de um setor: aumentam a unidade antiga e a nova.
  3. `INSERT` e `DELETE` em `cfg_units_assets_tags_links`: aumenta a unidade do setor filho.
  4. `UPDATE users SET last_online = ...`: `disp_cadastros` não muda.
  5. `UPDATE users SET name_short = ...`: `disp_cadastros` aumenta.
  6. `UPDATE` que regrava a mesma linha de `units` sem mudar valor: `disp_cadastros` não muda.
  7. Com `set local role authenticated`: a função devolve os dois grupos; `INSERT` direto em `offline_data_versions` falha.

- [ ] **Step 4: Escrever a migration**
  - `offline_data_versions(grupo text, chave bigint default 0, versao bigint not null default 1, alterado_em timestamp not null default timezone('America/Sao_Paulo', now()), primary key (grupo, chave))`. RLS ligada, `SELECT` para `authenticated`, sem escrita para `anon`/`authenticated`.
  - `fn_offline_bump_version(p_grupo text, p_chave bigint) returns void`: upsert que soma 1. `SECURITY DEFINER`, `search_path = public, pg_temp`, sem `EXECUTE` para `PUBLIC`/`anon`/`authenticated`.
  - Gatilhos `AFTER ... FOR EACH STATEMENT` com tabelas de transição (um por evento), funções `SECURITY DEFINER`, incrementando cada chave distinta uma vez, em ordem crescente (evita deadlock).
    - `disp_unidade`: `cfg_units_assets_tags` (chave `unit_id`, antiga e nova) e `cfg_units_assets_tags_links` (chave = `unit_id` do setor `unit_asset_tag_id`).
    - `disp_cadastros` (chave 0): `units`, `clients`, `cfg_companies`, `cfg_systems`, `cfg_units_types`, `cfg_units_statuses`, `cfg_assets_tags`, `cfg_assets_tags_subs`, `cfg_assets_statuses`, `cfg_assets_available_processing`, `cfg_assets_unavailable_reasons`, `users`.
  - No `UPDATE`, só incrementa se alguma linha mudou de fato (`old_rows EXCEPT new_rows` não vazio). Em `users`, comparar apenas `id, name_short`; em `clients`, apenas `id, name`.
  - `fn_offline_data_versions`: `STABLE SECURITY INVOKER`, `GRANT EXECUTE` só para `authenticated` e `service_role`.
  - Terminar com `NOTIFY pgrst, 'reload schema';`.

- [ ] **Step 5: Escrever o `_DOWN`**: remove gatilhos, funções e tabela criados.

- [ ] **Step 6: Pedir ao usuário que aplique a migration e rode o teste.** Esperado: `TESTE OK`.

- [ ] **Step 7: Commit** — `git add dev/supabase/migrations/20261221_*` ; `feat(offline): versões de dados mantidas por gatilhos`

### Task 2: Leitura das versões e decisão (função pura)

**Files:**
- Modify: `services/offline/offlineVersionsService.ts`, `services/dataService.ts`
- Create: `services/offline/availabilitySyncPlan.ts`
- Test: `services/offline/availabilitySyncPlan.test.ts`

**Interfaces:**
- Consumes: RPC da Task 1.
- Produces:
  - `offlineVersionsService.getOfflineDataVersions(groups: string[]): Promise<OfflineDataVersions>`, com `interface OfflineDataVersions { supported: boolean; groups: Record<string, Record<string, string>> }`; `PGRST202`/`42883` → `{ supported: false, groups: {} }`; outro erro é lançado. Proxy `dataService.getOfflineDataVersions`.
  - `interface AvailabilityVersions { cadastros: string; units: Record<string, string> }`
  - `toAvailabilityVersions(v: OfflineDataVersions): AvailabilityVersions | null` (`null` se não suportado; `cadastros` ausente = `'0'`)
  - `type AvailabilityPlan = { action: 'none' } | { action: 'full' } | { action: 'status' } | { action: 'units'; unitIds: string[] }`
  - `planAvailability(input: { hasBase: boolean; savedAt?: number; saved?: AvailabilityVersions; remote: AvailabilityVersions | null; now: number; reconnect: boolean }): AvailabilityPlan`
  - `MAX_UNITS_PER_ROUND = 50`

- [ ] **Step 1: Escrever os testes que falham**

```ts
import { planAvailability, toAvailabilityVersions } from './availabilitySyncPlan';

const H = 60 * 60 * 1000;
const NOW = 1000 * H;
const v = (cadastros = '1', units: Record<string, string> = { '13': '1' }) => ({ cadastros, units });
const input = (patch = {}) => ({ hasBase: true, savedAt: NOW - H, saved: v(), remote: v(), now: NOW, reconnect: false, ...patch });

describe('planAvailability', () => {
    it('nada mudou: não baixa, nem ao reconectar nem depois de 6 h', () => {
        expect(planAvailability(input({ reconnect: true, savedAt: NOW - 10 * H }))).toEqual({ action: 'none' });
    });
    it('base ausente, nunca baixada, sem versões salvas ou com 7 dias: completa', () => {
        for (const patch of [{ hasBase: false }, { savedAt: undefined }, { saved: undefined }, { savedAt: NOW - 7 * 24 * H }]) {
            expect(planAvailability(input(patch))).toEqual({ action: 'full' });
        }
    });
    it('cadastro mudou: completa', () => {
        expect(planAvailability(input({ remote: v('2') }))).toEqual({ action: 'full' });
    });
    it('só as unidades alteradas, novas ou removidas, em ordem', () => {
        const plan = planAvailability(input({ saved: v('1', { '13': '1', '14': '1' }), remote: v('1', { '13': '2', '15': '1' }) }));
        expect(plan).toEqual({ action: 'units', unitIds: ['13', '14', '15'] });
    });
    it('mais de 50 unidades alteradas: situação completa', () => {
        const units = Object.fromEntries(Array.from({ length: 51 }, (_, i) => [String(i + 1), '2']));
        expect(planAvailability(input({ remote: v('1', units) }))).toEqual({ action: 'status' });
    });
    it('sem a migration: 6 h completa, reconexão só a situação', () => {
        expect(planAvailability(input({ remote: null, savedAt: NOW - 6 * H }))).toEqual({ action: 'full' });
        expect(planAvailability(input({ remote: null, reconnect: true }))).toEqual({ action: 'status' });
        expect(planAvailability(input({ remote: null }))).toEqual({ action: 'none' });
    });
});

describe('toAvailabilityVersions', () => {
    it('não suportado: null; grupos ausentes: zero e vazio', () => {
        expect(toAvailabilityVersions({ supported: false, groups: {} })).toBeNull();
        expect(toAvailabilityVersions({ supported: true, groups: {} })).toEqual({ cadastros: '0', units: {} });
    });
});
```

- [ ] **Step 2:** `npx jest --config jest.config.cjs services/offline/availabilitySyncPlan.test.ts` — esperado: FAIL (módulo inexistente).
- [ ] **Step 3: Implementar** o módulo, o método no serviço e o proxy.
- [ ] **Step 4:** repetir o comando — esperado: PASS.
- [ ] **Step 5: Verificação padrão e commit** — `feat(offline): decisão de download da disponibilidade por versão`

### Task 3: Download por unidade e ligação no download automático

**Files:**
- Modify: `services/offline/offlineCatalogDownload.ts` (`downloadAvailabilityBase` e novo `syncAvailability`)
- Modify: `services/offline/offlineAutoSync.ts:219-225`, `services/offline/offlineAutoSyncPlan.ts` (`AutoSyncSaved`)
- Modify: `services/offline/availabilityReads.fixture.ts`, `docs/OFFLINE_MODO_CAMPO.md`
- Test: `services/offline/availabilityReads.test.ts`

**Interfaces:**
- Consumes: Task 2; `refreshUnitOnDevice(unitId): Promise<boolean>`; `readAvailabilityBase()`.
- Produces:
  - `downloadAvailabilityBase(statusOnly = false, force = false)`: `force` ignora o intervalo de 30 min.
  - `syncAvailability(saved: { availabilityAt?: number; availabilityVersions?: AvailabilityVersions }, reconnect: boolean): Promise<void>`: lê as versões, decide, baixa e atualiza `saved`; lança erro se algo não baixou.
  - `AutoSyncSaved.availabilityVersions?: AvailabilityVersions`

Regras de `syncAvailability`:
- Versões lidas **antes** de qualquer download; falha ao lê-las conta como não suportado.
- `full`: baixa a base, grava `availabilityAt` e as versões lidas.
- `status`: `downloadAvailabilityBase(true, true)` quando há versões; sem migration, `downloadAvailabilityBase(true)`. Grava as versões das unidades; não altera `availabilityAt`.
- `units`: `refreshUnitOnDevice` para cada uma, uma por vez; grava a versão só das que devolveram `true` (removida no servidor sai das salvas). Se alguma devolveu `false` e há internet, faz `downloadAvailabilityBase(true, true)`; dando certo, grava todas.

- [ ] **Step 1: Escrever os testes que falham** em `availabilityReads.test.ts`, com `server.getOfflineDataVersions` no fixture. A base do `beforeEach` já está baixada; `saved = { availabilityAt: Date.now(), availabilityVersions: { cadastros: '1', units: { '13': '1' } } }`.

| Teste | Servidor | Asserções |
|---|---|---|
| `sem mudança não baixa nada` | `{ disp_cadastros: {'0':'1'}, disp_unidade: {'13':'1'} }` | `getUnitAvailabilityBase` e `getUnitAvailabilityStatus` não chamados |
| `unidade alterada: baixa só ela` | `'13':'2'` | `getUnitAvailabilityStatus` chamado uma vez com `'13'`; `saved.availabilityVersions.units['13'] === '2'`; base completa não chamada |
| `guarda a versão lida antes do download` | `'13':'2'`; durante o download o mock passa a devolver `'3'` | salva `'2'` |
| `falha na unidade não grava a versão` | `'13':'2'`; `getUnitAvailabilityStatus` rejeita sempre | `syncAvailability` rejeita; salva continua `'1'` |
| `unidade sem resposta cai na situação completa` | `'13':'2'`; chamada com `'13'` devolve listas vazias, sem argumento devolve a normal | chamado sem unidade; salva `'2'` |
| `sem a migration mantém o prazo de 6 h` | `supported: false`; `availabilityAt` há 6 h | `getUnitAvailabilityBase` chamado; `availabilityVersions` indefinido |

- [ ] **Step 2:** `npx jest --config jest.config.cjs services/offline/availabilityReads.test.ts` — esperado: os novos FALHAM.
- [ ] **Step 3: Implementar.** Em `offlineAutoSync.ts`, o bloco `availabilityDue` vira uma tarefa única `() => syncAvailability(saved, trigger === 'reconnect')`.
- [ ] **Step 4:** repetir o comando — esperado: PASS, inclusive os antigos.
- [ ] **Step 5:** Atualizar `docs/OFFLINE_MODO_CAMPO.md` (quando a disponibilidade é baixada) e o status no spec.
- [ ] **Step 6: Verificação padrão e commit** — `feat(offline): disponibilidade baixa só o que mudou`
- [ ] **Step 7: Conferência manual** no aparelho, com a migration aplicada: sem mudanças, a rodada não consulta `cfg_units_assets_tags`; após um informe feito em outro usuário, consulta só aquela unidade.
