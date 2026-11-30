# Botão Disponibilidade na Programação Diária — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Botão DISPONIBILIDADE na Programação Diária que abre o calendário das equipes na semana do dia selecionado, com a coluna destacada e edição.

**Architecture:** `TeamShiftsCalendarModal` ganha a prop `highlightDate`. Um componente novo carrega os dados do prestador do contrato (TanStack Query) e renderiza esse modal. Uma migration libera as duas funções do calendário para quem acessa a Programação.

**Tech Stack:** React 19, TypeScript, TanStack Query, Jest + Testing Library, Supabase (plpgsql).

**Spec:** `docs/superpowers/specs/2026-11-29-botao-disponibilidade-programacao-design.md`

## Global Constraints

- Texto do botão: `DISPONIBILIDADE`; visível para quem acessa a Programação, sem outra permissão.
- Quem vê o botão edita: `canSaveCalendar` sempre `true`; `canCloseMonth` sempre `false`.
- Mês fechado abre só para consulta.
- Equipes do departamento prestador do contrato (`contract.providerDepartmentId`, `contract.providerCompanyId`).
- A tela Ociosidade não muda de comportamento.
- Imports relativos; código e textos em português; migration aplicada manualmente, com `_DOWN`.
- Antes de cada commit: `npx tsc --noEmit && npm test && npm run lint:eslint`.

## Review Focus

1. Reabrir o modal depois de ligar/desligar um turno no card: o rascunho deve vir do banco, não do cache, senão confirmar desfaz a mudança (Tarefa 2).
2. Falha ao carregar (sem rede, sem a migration): mensagem de erro, modal não abre vazio, e confirmar nunca fica disponível com lista incompleta (Tarefa 2).
3. Falha ao confirmar: modal continua aberto, com o rascunho (Tarefa 2).
4. Mês fechado: sem botão CONFIRMAR e sem cópia, ainda com o destaque (Tarefa 2).
5. Tela estreita: a coluna do dia fica visível sem rolar na horizontal (Tarefa 1).

---

### Task 1: Destaque do dia no modal

**Files:**
- Modify: `components/dashboards/TeamShiftsCalendarModal.tsx`
- Test: `components/dashboards/TeamShiftsCalendarModal.test.tsx` (novo)

**Interfaces:**
- Produces: prop opcional `highlightDate?: string` (`YYYY-MM-DD`) em `TeamShiftsCalendarModal`.

- [ ] **Step 1: Escrever os testes** (mockar `../reports/TeamShiftsCalendarPDFButton` com um componente que retorna `null`; `monthRef="2026-11-01"`, uma equipe `{ teamId: '1', teamName: 'Equipe A', normalShifts: 0, extraShifts: 0, visits: [] }`)
  - `abre na semana do dia destacado`: `highlightDate="2026-11-18"` → texto `Semana 4 de 6`; exatamente um `columnheader` com `aria-current="date"`, contendo `18/11`; a célula da equipe nesse dia tem `data-highlighted="true"`.
  - `o destaque fica só naquele dia`: após clicar em `Próxima semana`, nenhum `[aria-current="date"]` nem `[data-highlighted]`.
  - `sem highlightDate abre na semana 1`: `Semana 1 de 6`, sem destaque.
  - `rola até a coluna do dia`: definir `Element.prototype.scrollIntoView = jest.fn()`; com `highlightDate`, chamado com `{ inline: 'center', block: 'nearest' }`.
- [ ] **Step 2:** `npx jest --config jest.config.cjs components/dashboards/TeamShiftsCalendarModal.test.tsx` → FAIL.
- [ ] **Step 3: Implementar.** Estado inicial de `weekIndex` = índice da semana que contém `highlightDate` (0 se não houver). `th` do dia com `aria-current="date"`, `td` com `data-highlighted="true"`, ambos com fundo `bg-primary/10` (claro e escuro) e bordas laterais `border-x-2 border-x-primary`. `ref` no `th` e `scrollIntoView?.(...)` em um efeito na montagem.
- [ ] **Step 4:** mesmo comando → PASS.
- [ ] **Step 5: Commit** `feat(disponibilidade): calendário abre na semana do dia, com a coluna destacada`

---

### Task 2: Modal de disponibilidade da Programação

**Files:**
- Create: `components/orderRequests/dailySchedule/ScheduleAvailabilityCalendarModal.tsx`
- Create: `hooks/useShiftHours.ts`
- Modify: `views/Dashboards/DashboardTeamShiftsScreen.tsx` (passa a usar `useShiftHours`)
- Test: `components/orderRequests/dailySchedule/ScheduleAvailabilityCalendarModal.test.tsx`

**Interfaces:**
- Consumes: `highlightDate` (Tarefa 1); `dataService.getTeamShiftsStats(companyId, departmentId, year, month, 1)`, `getTeamShiftsCalendar(monthRef, departmentId)`, `getTeamShiftsMonthLock(monthRef, departmentId)`, `saveTeamShiftsCalendar(monthRef, departmentId, entries)`.
- Produces:
  - `useShiftHours(): { normalShiftHours: string; extraShiftHours: string; setHoursField: (field: 'normal' | 'extra', value: string) => void }`, com a lógica que hoje está na Ociosidade (chaves `team_shifts_hours_normal` / `team_shifts_hours_extra`, padrão `'11'`, só dígitos, ponto e vírgula).
  - `ScheduleAvailabilityCalendarModal: React.FC<{ companyId?: string; departmentId: string; date: string; onClose: () => void; onSaved: () => void }>`.

- [ ] **Step 1: Escrever os testes** (mockar `dataService`, `sonner` e o botão de PDF; `date="2026-11-18"`, `departmentId="5"`, `companyId="2"`; `QueryClientProvider` próprio)
  - `carrega o mês do dia e destaca a coluna`: chamadas `getTeamShiftsStats('2','5',2026,11,1)`, `getTeamShiftsCalendar('2026-11-01','5')`, `getTeamShiftsMonthLock('2026-11-01','5')`; aparece `Semana 4 de 6`; não há botão `Fechar mês`.
  - `confirma e avisa a tela`: marcar TN, clicar `CONFIRMAR` → `saveTeamShiftsCalendar('2026-11-01','5',[{ teamId:'1', date:'2026-11-18', shiftType:'TN' }])`, depois `onSaved` e `onClose` chamados e `toast.success('Contagem diária salva e totais mensais atualizados.')`.
  - `falha ao confirmar mantém o modal`: save rejeita com `Error('Falhou')` → `role="alert"` com `Falhou`; `onClose` não chamado.
  - `mês fechado só consulta`: lock não nulo → sem `CONFIRMAR` e sem `Copiar calendário de outra competência`; coluna destacada presente.
  - `erro na carga fecha com mensagem`: `getTeamShiftsCalendar` rejeita com `Error('sem permissão')` → `toast.error('sem permissão')`, `onClose` chamado, nenhum `dialog` com `Disponibilidade das Equipes`.
  - `reabrir busca de novo`: montar, desmontar e montar com o mesmo `QueryClient`, a segunda carga devolvendo uma marcação nova → o botão aparece com `aria-pressed="true"` e `getTeamShiftsCalendar` foi chamado 2 vezes.
- [ ] **Step 2:** `npx jest --config jest.config.cjs ScheduleAvailabilityCalendarModal` → FAIL.
- [ ] **Step 3: Implementar.** Um único `useQuery` com chave `['daily-schedule-calendar', departmentId, monthRef]`, `Promise.all` das três leituras, `gcTime: 0`, `retry: false`, `refetchOnWindowFocus: false`, `refetchOnReconnect: false`. Enquanto carrega, portal com fundo escuro e `<Loading size="md" />`. O calendário só é montado com os dados completos (o rascunho dele nasce das `entries`). `onCopyCompetence` usa `getTeamShiftsCalendar`. `onRequestCloseMonth` é função vazia. Extrair `useShiftHours` e usá-lo também na Ociosidade.
- [ ] **Step 4:** mesmo comando → PASS; `npx tsc --noEmit` sem erros.
- [ ] **Step 5: Commit** `feat(programacao): carrega e salva o calendário das equipes do prestador`

---

### Task 3: Botão na tela e migration

**Files:**
- Modify: `views/Dashboards/OrdersDailyScheduleScreen.tsx` (barra de ações, junto ao PDF e ao WhatsApp)
- Create: `dev/supabase/migrations/20261215_team_shifts_calendar_daily_schedule_access.sql`
- Create: `dev/supabase/migrations/20261215_team_shifts_calendar_daily_schedule_access_DOWN.sql`
- Test: `views/Dashboards/OrdersDailyScheduleScreen.test.tsx` se já existir; senão, conferência manual (Step 4)

**Interfaces:**
- Consumes: `ScheduleAvailabilityCalendarModal` (Tarefa 2); `refetchAvailability` já existente na tela.

- [ ] **Step 1: Botão.** Estado `availabilityOpen` (não confundir com `calendarOpen`, que é o seletor de dia). Botão com ícone `event_available`, texto `DISPONIBILIDADE`, altura `h-8`, `disabled={!contract?.providerDepartmentId}`. Modal montado só com `availabilityOpen`, recebendo `contract.providerCompanyId`, `contract.providerDepartmentId` e `date`; `onSaved={refetchAvailability}`.
- [ ] **Step 2: Migration.** `BEGIN; ... NOTIFY pgrst, 'reload schema'; COMMIT;`. Antes, confirmar com `grep -rn "save_team_shifts_calendar\|get_team_shifts_calendar" dev/supabase/migrations` que `20261103` é a última definição; se o MCP `supabase-ro` estiver disponível, comparar com o banco vivo. Copiar as duas funções de `20261103` com `CREATE OR REPLACE`, mudando só a condição de acesso: dentro do `v_is_admin_super IS NOT TRUE AND NOT EXISTS (...)`, acrescentar `AND NOT public.fc_has_route_permission('orders_daily_schedule', 'view')`. Manter `REVOKE`/`GRANT`. Cabeçalho no padrão de `20261214`, citando a dependência dela e de `20261103`.
- [ ] **Step 3: DOWN.** As duas funções exatamente como em `20261103`.
- [ ] **Step 4: Verificar.** `npx tsc --noEmit && npm test && npm run lint:eslint` sem erros; `diff` entre a migration e `20261103` mostra, no corpo das funções, apenas as duas condições novas.
- [ ] **Step 5: Commit** `feat(programacao): botão Disponibilidade abre o calendário das equipes`
- [ ] **Step 6: Entregar ao usuário** o caminho da migration para aplicar no SQL Editor e o roteiro: com um usuário sem permissão do calendário, abrir pela Programação, conferir o destaque, confirmar, ver os cards atualizados e testar um mês fechado.
