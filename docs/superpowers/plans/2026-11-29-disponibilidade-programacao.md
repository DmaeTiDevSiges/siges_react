# Disponibilidade na Programação Diária Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mostrar na Programação Diária a disponibilidade de cada equipe no dia e avisar antes de programar OS numa equipe indisponível, sem bloquear.

**Architecture:** Uma RPC somente leitura devolve os turnos do dia por equipe avaliável. Um módulo puro traduz isso em situação (selo, ordem, aviso) e a tela consome por `useQuery`, separado da carga do quadro: se a consulta falhar, o quadro segue como hoje.

**Tech Stack:** React 19, TypeScript, TanStack Query, Supabase (RPC), Jest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-29-disponibilidade-programacao-design.md`

## Global Constraints

- A tela informa e avisa; **nunca bloqueia** nem impede carregar ou salvar a programação.
- Mês preenchido = o departamento tem ao menos uma marcação em equipe avaliável no mês.
- Departamento = `contract.providerDepartmentId`.
- Dia passado: mostra selo, sem aviso.
- Permissão: `can_view` de `orders_daily_schedule`.
- Selos: `TN` azul, `TE` roxo, `Indisponível`; sem informação não tem selo.
- Fora do escopo: PDF, WhatsApp, horas/capacidade, offline, edição do calendário.
- Proxy no `dataService` no formato `nome: (...args: Parameters<…>): ReturnType<…> => svc.nome(...args)`; imports relativos; comentários em português.
- Não alterar `fn_orders_daily_schedule_board`, `get_team_shifts_calendar` nem permissões existentes.
- Não incluir `public/app_version.txt` (alteração alheia) em nenhum commit.

## Preparação (antes da Task 1)

- [ ] Criar a branch própria, que é o que torna o desfazer simples:

```bash
git switch -c feat/disponibilidade-programacao
git tag antes-disponibilidade
git add docs/superpowers/specs/2026-11-29-disponibilidade-programacao-design.md docs/superpowers/plans/2026-11-29-disponibilidade-programacao.md
git commit -m "docs(programacao): desenho e plano da disponibilidade"
```

## Review Focus

1. Consulta falha depois de já ter mostrado selos (rede caiu): selos, avisos e reordenação somem, em vez de ficarem desatualizados (Task 2).
2. Troca de data ou contrato: nunca mostrar a disponibilidade do dia anterior enquanto carrega (Task 2, pela chave da consulta).
3. Aviso aberto e a data/contrato muda: o aviso fecha sem mover a OS (Task 4, conferência manual).
4. Movimento que já seria recusado (OS presa à própria equipe, OS já na coluna): mostra a recusa de hoje, sem aviso antes (Task 4, conferência manual).
5. Equipe não avaliável num mês preenchido: sem selo, nunca "Indisponível" (Task 1).

---

### Task 1: Banco, serviço e regra da situação

**Files:**
- Create: `dev/supabase/migrations/20261213_orders_daily_schedule_availability.sql` e `…_DOWN.sql`
- Create: `services/orders/dailyScheduleAvailability.ts`
- Modify: `services/orders/dailyScheduleService.ts`, `services/dataService.ts`
- Test: `services/orders/dailyScheduleAvailability.test.ts`

**Interfaces — Produces:**

```ts
export interface TeamDayAvailabilityRow { teamId: string; shifts: Array<'TN' | 'TE'>; monthFilled: boolean }
export type TeamAvailability =
    | { status: 'available'; shifts: Array<'TN' | 'TE'> }
    | { status: 'unavailable' }
    | { status: 'unknown' };
export type AvailabilityByTeam = Record<string /* cfg_teams.id */, TeamAvailability>;
export const toAvailabilityByTeam: (rows: TeamDayAvailabilityRow[]) => AvailabilityByTeam;
export const availabilityOf: (map: AvailabilityByTeam, teamId: string) => TeamAvailability; // ausente → unknown
// dailyScheduleService.getTeamsAvailability(departmentId: string, date: string): Promise<TeamDayAvailabilityRow[]>
// dataService.getDailyScheduleAvailability (proxy)
```

- [ ] **Step 1: Teste que falha**

```ts
it('traduz as cinco situações', () => {
    const map = toAvailabilityByTeam([
        { teamId: '1', shifts: ['TN'], monthFilled: true },
        { teamId: '2', shifts: ['TE'], monthFilled: true },
        { teamId: '3', shifts: ['TN', 'TE'], monthFilled: true },
        { teamId: '4', shifts: [], monthFilled: true },
        { teamId: '5', shifts: [], monthFilled: false },
    ]);
    expect(map['1']).toEqual({ status: 'available', shifts: ['TN'] });
    expect(map['2']).toEqual({ status: 'available', shifts: ['TE'] });
    expect(map['3']).toEqual({ status: 'available', shifts: ['TN', 'TE'] });
    expect(map['4']).toEqual({ status: 'unavailable' });
    expect(map['5']).toEqual({ status: 'unknown' });
});
it('equipe fora da resposta (não avaliável) é sem informação', () => {
    expect(availabilityOf({}, '99')).toEqual({ status: 'unknown' });
});
```

- [ ] **Step 2:** `npx jest --config jest.config.cjs dailyScheduleAvailability` → FALHA (módulo inexistente).
- [ ] **Step 3:** Implementar o módulo, o método do serviço (RPC com `p_department_id`, `p_date`; `team_id`→string, `shift_types`→`shifts`, `month_filled`→`monthFilled`; erro vira `throw`) e o proxy.
- [ ] **Step 4:** Criar a migration (transação, idempotente, cabeçalho no padrão das anteriores):

```sql
CREATE OR REPLACE FUNCTION public.fn_orders_daily_schedule_availability(
    p_department_id BIGINT,
    p_date          DATE
)
RETURNS TABLE (team_id BIGINT, shift_types TEXT[], month_filled BOOLEAN)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
    v_start  DATE := date_trunc('month', p_date)::date;
    v_filled BOOLEAN;
BEGIN
    IF NOT public.fc_has_route_permission('orders_daily_schedule', 'view') THEN
        RAISE EXCEPTION 'Sem permissão para consultar a disponibilidade.' USING ERRCODE = '42501';
    END IF;
    IF p_department_id IS NULL OR p_date IS NULL THEN
        RAISE EXCEPTION 'Departamento e data são obrigatórios.' USING ERRCODE = '22023';
    END IF;

    SELECT EXISTS (
        SELECT 1
          FROM public.teams_shifts_calendar c
          JOIN public.cfg_teams t ON t.id = c.team_id
         WHERE t.department_id = p_department_id
           AND t.is_evaluable IS TRUE
           AND c.shift_date >= v_start
           AND c.shift_date < (v_start + INTERVAL '1 month')::date
    ) INTO v_filled;

    RETURN QUERY
    SELECT t.id,
           COALESCE(array_agg(c.shift_type ORDER BY c.shift_type DESC) FILTER (WHERE c.shift_type IS NOT NULL), '{}'::text[]),
           v_filled
      FROM public.cfg_teams t
      LEFT JOIN public.teams_shifts_calendar c ON c.team_id = t.id AND c.shift_date = p_date
     WHERE t.department_id = p_department_id
       AND t.is_evaluable IS TRUE
     GROUP BY t.id;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_orders_daily_schedule_availability(BIGINT, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_orders_daily_schedule_availability(BIGINT, DATE) TO authenticated, service_role;
```

Terminar com `NOTIFY pgrst, 'reload schema';`. O `_DOWN` faz apenas `DROP FUNCTION IF EXISTS public.fn_orders_daily_schedule_availability(BIGINT, DATE);` e o mesmo `NOTIFY`.

- [ ] **Step 5:** Teste → PASSA; `npx tsc --noEmit` sem erros.
- [ ] **Step 6: Commit** — `feat(programacao): consulta a disponibilidade das equipes no dia`

### Task 2: Selo no card e ordem das equipes

**Files:**
- Create: `hooks/useDailyScheduleAvailability.ts`, `components/orderRequests/dailySchedule/ScheduleAvailabilityBadge.tsx`
- Modify: `ScheduleTeamColumn.tsx`, `services/orders/dailyScheduleTeamOrder.ts`, `views/Dashboards/OrdersDailyScheduleScreen.tsx`
- Test: `ScheduleTeamColumn.test.tsx`, `dailyScheduleTeamOrder.test.ts`, `hooks/useDailyScheduleAvailability.test.tsx`

**Interfaces:**
- Consumes: Task 1.
- Produces: `useDailyScheduleAvailability(departmentId: string | undefined, date: string): { availability: AvailabilityByTeam; refetch: () => void }`; prop `availability?: TeamAvailability` em `ScheduleTeamColumn`; `sortTeamsByScheduledLoad(teams, columns, availability: AvailabilityByTeam = {})`.

- [ ] **Step 1: Testes que falham**

```ts
// ordem: com OS (por nome, mesmo indisponível); sem OS: disponível, sem informação, indisponível
const teams = [team('1', 'Ana'), team('2', 'Beto'), team('3', 'Caio'), team('4', 'Zeca')];
const availability = {
    '1': { status: 'unavailable' }, '3': { status: 'available', shifts: ['TN'] }, '4': { status: 'unavailable' },
} as const;
expect(sortTeamsByScheduledLoad(teams, { '4': [{}] }, availability).map(t => t.leaderName))
    .toEqual(['Zeca', 'Caio', 'Beto', 'Ana']);
```

```tsx
// card
// 'selo dos turnos': availability available ['TN','TE'] → getByText('TN') e getByText('TE')
// 'indisponível': getByText('Indisponível') e a região (aria-label) com classe 'opacity-60'
// 'sem informação': queryByText('Indisponível'), queryByText('TN') nulos
```

```tsx
// hook (dataService mockado, QueryClientProvider com retry: false)
// 'sem departamento não consulta': mock não chamado, availability {}
// 'sucesso': availability['1'].status === 'available'
// 'erro depois do sucesso': mock passa a rejeitar, refetch() → waitFor availability igual a {}
```

- [ ] **Step 2:** `npx jest --config jest.config.cjs dailyScheduleTeamOrder ScheduleTeamColumn useDailyScheduleAvailability` → FALHA.
- [ ] **Step 3:** Implementar. Hook: `queryKey: ['daily-schedule-availability', departmentId, date]`, `enabled: !!departmentId`, `retry: false`, sem `placeholderData`; em `isError` devolve `{}` (referência estável). Card: selo no cabeçalho; `opacity-60` só quando `unavailable` e sem arraste em andamento (o estado de arraste de hoje prevalece).
- [ ] **Step 4:** Na tela: chamar o hook com `contract?.providerDepartmentId`, passar o mapa à ordenação e `availabilityOf(availability, team.teamId)` a cada coluna; chamar `refetch()` no botão atualizar (junto de `loadBoard(true)`).
- [ ] **Step 5:** Testes → PASSAM; `npx tsc --noEmit`.
- [ ] **Step 6: Commit** — `feat(programacao): mostra a disponibilidade e ordena as equipes`

### Task 3: Aviso nos componentes (confirmação, autorização e menu)

**Files:**
- Create: `components/orderRequests/dailySchedule/ScheduleUnavailableModal.tsx`
- Modify: `ScheduleAuthorizeModal.tsx`, `ScheduleOrderActionsModal.tsx`
- Test: `ScheduleUnavailable.test.tsx` na mesma pasta

**Interfaces — Produces:**
- `ScheduleUnavailableModal: React.FC<{ target: { orderMask: string; team: DailyScheduleTeam } | null; onCancel(): void; onConfirm(): void }>`, sobre `components/ui/Modal` com `type="warning"`, título `EQUIPE INDISPONÍVEL`, botão `Programar mesmo assim`.
- `ScheduleAuthorizeModal`: prop `unavailable?: boolean`.
- `ScheduleOrderActionsModal`: prop `unavailableTeamIds?: ReadonlySet<string>` (`cfg_teams.id`).

- [ ] **Step 1: Testes que falham** (mockar `dataService.getPlans`)

```tsx
// confirmação: texto contém a máscara, o código da equipe e 'sem turno lançado neste dia';
//   'Programar mesmo assim' chama onConfirm; cancelar chama onCancel
// autorização: unavailable → mostra 'A equipe está indisponível neste dia.'; sem a prop, não mostra
// menu: equipe em unavailableTeamIds → descrição 'Equipe: EQ-2 · Indisponível', botão continua habilitado
```

- [ ] **Step 2:** `npx jest --config jest.config.cjs ScheduleUnavailable` → FALHA.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Teste → PASSA; `npx tsc --noEmit`.
- [ ] **Step 5: Commit** — `feat(programacao): avisos de equipe indisponível`

### Task 4: Ligar o aviso aos movimentos e documentar

**Files:**
- Modify: `views/Dashboards/OrdersDailyScheduleScreen.tsx` (`requestMove` e modais), `docs/PLANO_PROGRAMACAO_DIARIA.md`

**Interfaces — Consumes:** Tasks 1 a 3.

- [ ] **Step 1:** `requestMove(order, from, to, index, confirmed = false)`. Estado `pendingUnavailable: { order, from, to, index, team } | null`. O aviso entra **depois** de todas as recusas, apenas nos ramos que fazem a OS entrar numa equipe: `placeInOwnTeam` e os dois `moveAuthorized`. Se `!confirmed` e a equipe está `unavailable`, guarda o pendente e retorna. O ramo `setPendingAuth` não abre este aviso (usa a prop `unavailable`). Reordenar e voltar para faixas não avisam.
- [ ] **Step 2:** Confirmar chama o `requestMove` atual com `confirmed = true` (o quadro é reavaliado naquele momento) e limpa o pendente; cancelar só limpa.
- [ ] **Step 3:** Limpar `pendingUnavailable` quando mudar `contractId` ou `date`. Passar `unavailableTeamIds` ao menu (vazio em dia passado) e `unavailable` à autorização.
- [ ] **Step 4:** Documentar no plano da Programação uma seção "Disponibilidade" com a tabela de situações da spec e a migration 20261213.
- [ ] **Step 5:** `npx tsc --noEmit && npm test && npm run lint:eslint` → sem falhas nem erros de lint.
- [ ] **Step 6:** Conferência manual (após aplicar a migration), em um dia atual ou futuro:
  - arrastar e usar o menu para equipe indisponível: aviso; cancelar não muda nada; confirmar programa;
  - OS Autorizada de uma coluna para outra indisponível: aviso;
  - OS presa à própria equipe solta em outra: só a recusa de hoje;
  - reordenar dentro da coluna: sem aviso;
  - com o aviso aberto, trocar a data: fecha sem mover;
  - dia passado: selos, nenhum aviso.
- [ ] **Step 7: Commit** — `feat(programacao): avisa antes de programar equipe indisponível`

---

## Como desfazer (somente se solicitado)

A funcionalidade **não grava dados**: só lê o calendário. Desfazer não perde nada. OSs programadas enquanto ela estava ativa continuam programadas.

Antes de qualquer comando: `git status` limpo e confirmar com o usuário qual caso se aplica.

**Caso 1 — a branch ainda não foi integrada.** Voltar para a branch de origem; a nova fica guardada:

```bash
git switch feat/documentos-unidades
```

Apagar a branch (`git branch -D feat/disponibilidade-programacao`) só com pedido explícito.

**Caso 2 — já integrada ou publicada.** Reverter por novos commits, sem reescrever o histórico:

```bash
git log --oneline antes-disponibilidade..feat/disponibilidade-programacao   # conferir a lista
git revert --no-commit antes-disponibilidade..feat/disponibilidade-programacao
git commit -m "revert(programacao): remove a disponibilidade das equipes"
```

Se a integração foi por squash ou merge, reverter o commit resultante (`git revert <hash>`, com `-m 1` se for merge). Havendo conflito com trabalho posterior, resolver mantendo o posterior. Depois: `npx tsc --noEmit && npm test && npm run lint:eslint`.

O revert apaga também os arquivos da migration. Por isso, **antes** dele, copiar o conteúdo do `_DOWN`.

**Banco (opcional).** O usuário aplica o `_DOWN` no SQL Editor, de preferência depois de publicar o app sem a funcionalidade. A ordem inversa também é segura: sem a função, o quadro apenas deixa de mostrar selos.

**Desfazer só uma parte.** Os avisos (Tasks 3 e 4) podem ser revertidos sozinhos, mantendo selos e ordem: `git revert` dos commits da Task 4 e depois da Task 3.
