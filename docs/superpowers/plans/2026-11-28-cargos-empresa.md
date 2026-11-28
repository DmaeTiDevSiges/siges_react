# Cargos por empresa — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cadastrar cargos por empresa, vinculá-los aos usuários e mostrá-los nas telas e PDFs, preservando o cargo da época nas visitas.

**Architecture:** Tabela `cfg_companies_jobs`; cargo atual em `users.company_job_id`; histórico gravado por gatilhos em `orders_visits_teams` e `orders_visits`. O app não altera views: lê um "diretório" (cargos + usuário → cargo) em cache e resolve o texto a exibir com funções puras.

**Tech Stack:** React 19, TypeScript, TanStack Query, Supabase (Postgres/RLS), `@react-pdf/renderer`, Jest.

**Spec:** `docs/superpowers/specs/2026-11-28-cargos-empresa-design.md`

## Global Constraints

- Ler `AGENTS.md` e `docs/agents/` (arquitetura de serviços, migrations) antes de começar. Textos e comentários em pt-BR; imports relativos.
- Serviço novo em `services/companies/`; no `dataService` só proxy no formato `nome: (...args: Parameters<typeof svc.nome>): ReturnType<typeof svc.nome> => svc.nome(...args)`.
- Leitura em tela: TanStack Query, chave começando pelo recurso (`['company-jobs', ...]`).
- A migration é aplicada **manualmente pelo usuário**, antes de publicar o app. Não executar SQL no banco.
- Empresa do usuário = `cfg_teams.company_id` da equipe; sem equipe, `users.company_id`.
- Exibição: equipe do PDF da visita `Nome (CÓDIGO)`; demais lugares, código abaixo do nome; quadro de aprovações, **descrição completa** abaixo do nome, sem cortar. Sem cargo: nada (sem linha ou parênteses vazios).
- Mensagens fixas: `Já existe um cargo com este código nesta empresa.` e `Cargo já registrado em visita: código, descrição e empresa não podem ser alterados.`
- Fora do escopo: `orders_visits_extras_teams`, chat, solicitante (texto livre), preenchimento retroativo, permissões.
- Verificação antes de cada commit: `npx tsc --noEmit && npm test && npm run lint:eslint`.
- Branch `feat/cargos-empresa` em worktree (superpowers:using-git-worktrees), a partir de `feat/disponibilidade-offline` (30 commits à frente da `main` em 28/11, mesmos arquivos offline). A árvore atual tem alterações não commitadas de outra frente: não incluí-las. Copiar para o worktree o desenho e este plano (ainda não versionados).

## Review Focus

1. Salvar o perfil sem mexer no campo Cargo não pode apagar o cargo (Tarefa 4: `não envia companyJobId se o campo não foi alterado`).
2. Visita antiga/sincronizada sem cargo não pode mostrar o cargo atual (Tarefa 2: `registro sem cargo fica em branco`; Tarefa 6: falha ao ler aprovações → em branco).
3. Troca de empresa ou de equipe para outra empresa limpa o cargo, inclusive quando feita por líder não admin, sem erro (Tarefa 1: casos no `_TESTE.sql`).
4. Falha ao carregar os cargos (offline sem cache, migration ausente) não pode impedir a tela nem a geração do PDF (Tarefa 2: `diretório vazio em caso de erro`).
5. Descrição longa no quadro de aprovações não pode sobrepor assinaturas nem rodapé (Tarefa 6: conferência visual com descrição de 60 caracteres).

Limitação conhecida (não tratada): mudar a empresa de uma **equipe** não limpa os cargos dos membros até o cadastro deles ser alterado.

---

### Task 1: Migration

**Files:**
- Create: `dev/supabase/migrations/20261208_add_companies_jobs.sql`, `..._DOWN.sql`, `..._TESTE.sql`

**Interfaces — Produces:** tabela `cfg_companies_jobs(id, company_id, code, description, is_available, is_deleted)`; `users.company_job_id`; `orders_visits_teams.company_job_id`; `orders_visits.ov_{reported,revised,disapproved,approved,approved_filed}_company_job_id`.

- [ ] **Step 1: Escrever a migration** seguindo o cabeçalho, `BEGIN/COMMIT`, idempotência, auditoria e `GRANT claude_ro` de `20261206_add_assets_tags_subs_locations.sql`.

Estrutura:
- Tabela: `id bigint identity`, `company_id bigint NOT NULL REFERENCES cfg_companies(id)`, `code varchar NOT NULL`, `description varchar NOT NULL`, `is_available`/`is_deleted boolean NOT NULL`; `CHECK (btrim(code) <> '' AND btrim(description) <> '')`.
- `CREATE UNIQUE INDEX uq_companies_jobs_code ON cfg_companies_jobs (company_id, upper(btrim(code))) WHERE NOT is_deleted;`
- RLS: `SELECT` para `authenticated`; `INSERT` e `UPDATE` com `EXISTS (SELECT 1 FROM public.fn_users_caller() c WHERE c.is_admin_super)`. Sem `DELETE`.
- Sete colunas FK novas, cada uma com índice parcial `WHERE <coluna> IS NOT NULL`.

Gatilhos (todas as funções `SECURITY DEFINER SET search_path TO 'public','pg_temp'`):

```sql
-- Cargo atual de um usuário (NULL se usuário nulo).
CREATE OR REPLACE FUNCTION public.fn_user_company_job(p_user_id bigint) RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $$ SELECT company_job_id FROM public.users WHERE id = p_user_id $$;

-- users: BEFORE INSERT OR UPDATE
--  v_company := COALESCE((SELECT company_id FROM cfg_teams WHERE id = NEW.team_id), NEW.company_id)
--  1) UPDATE em que a empresa calculada mudou (OLD x NEW) e o cargo não é de v_company → NEW.company_job_id := NULL.
--  2) cargo alterado para valor NÃO nulo diferente do anterior, ou removido sem mudança de empresa,
--     por chamador não admin (auth.uid() NOT NULL e sem is_admin/is_admin_super) →
--     RAISE 'Somente administrador pode definir o cargo.' ERRCODE '42501'.
--  3) cargo não nulo e de outra empresa → RAISE 'O cargo não pertence à empresa do usuário.' ERRCODE '23514'.

-- orders_visits_teams: BEFORE INSERT OR UPDATE
IF TG_OP = 'UPDATE' AND NEW.user_id IS NOT DISTINCT FROM OLD.user_id THEN
    IF auth.uid() IS NOT NULL THEN NEW.company_job_id := OLD.company_job_id; END IF;
ELSIF NOT (auth.uid() IS NULL AND (
        (TG_OP = 'INSERT' AND NEW.company_job_id IS NOT NULL) OR
        (TG_OP = 'UPDATE' AND NEW.company_job_id IS DISTINCT FROM OLD.company_job_id))) THEN
    NEW.company_job_id := public.fn_user_company_job(NEW.user_id);
END IF;
RETURN NEW;
```

`orders_visits` (`BEFORE INSERT OR UPDATE`): a mesma regra, repetida para cada etapa, trocando a condição de recálculo por "`TG_OP='INSERT'` ou mudou `ov_<etapa>_user_id` ou mudou `ov_<etapa>_at`"; quando não recalcula e `auth.uid()` não é nulo, mantém `OLD`.

`cfg_companies_jobs` (`BEFORE UPDATE`): se `code`, `description` ou `company_id` mudaram, `auth.uid()` não é nulo e o `id` aparece em alguma das seis colunas de visita → `RAISE` com a mensagem fixa, `ERRCODE '23514'`. Mudança de `company_id` também é recusada se algum usuário usa o cargo.

- [ ] **Step 2: `_DOWN.sql`** remove gatilhos, funções, colunas e tabela (e a linha em `cfg_audits_tables`), nessa ordem, sem `CASCADE`.

- [ ] **Step 3: `_TESTE.sql`** em `BEGIN ... ROLLBACK`, com blocos `DO` + `ASSERT`, simulando usuário logado por `set_config('request.jwt.claims', ...)`. Casos: inclusão na equipe copia o cargo; promoção posterior não altera; UPDATE de `order_id` enviando outro cargo mantém o antigo; reportar grava o cargo e limpar o usuário limpa a coluna; líder não admin muda a equipe para outra empresa → cargo vira NULL sem erro; não admin altera cargo → `42501`; cargo de outra empresa → `23514`; editar código/descrição de cargo usado → `23514`; inativar cargo usado → permitido; código repetido com caixa diferente → `23505`; não super admin insere cargo → recusado.

- [ ] **Step 4:** Entregar os arquivos ao usuário para aplicar e rodar o teste. Registrar no retorno que **não foram executados** por quem implementou.

- [ ] **Step 5: Commit** `feat(db): cargos por empresa com histórico nas visitas`

### Task 2: Tipos, serviço, regras e offline

**Files:**
- Create: `services/companies/companyJobsService.ts` (+ `.test.ts`), `utils/companyJobs.ts` (+ `.test.ts`), `services/companies/jobDirectory.ts` (+ `.test.ts`)
- Modify: `types/index.ts`, `services/dataService.ts`, `services/offline/offlineLayer.ts` (`OFFLINE_READ_METHODS`), `services/offline/fieldPackageService.ts`, `services/orders/visitsService.ts` (`getOrderVisitTeam` ~l.795 e a leitura em lote ~l.844)

**Interfaces — Produces:**
```ts
// types/index.ts
export interface CompanyJob { id: string; companyId: string; code: string; description: string; isAvailable: boolean }
export interface VisitApprovalJobs { reported: string | null; revised: string | null; disapproved: string | null; approved: string | null; approvedFiled: string | null }
export interface JobDirectory { jobs: CompanyJob[]; userJobs: Record<string, string> } // userId → jobId
// OrderVisitTeam ganha: companyJobId?: string | null

// companyJobsService (todos com proxy no dataService)
getCompanyJobs(): Promise<CompanyJob[]>               // todas as empresas, inclusive inativos, por code; is_deleted → isAvailable false
createCompanyJob(job: Omit<CompanyJob, 'id'>): Promise<void>
updateCompanyJob(id: string, patch: Partial<Pick<CompanyJob, 'code' | 'description' | 'isAvailable'>>): Promise<void>
getUserCompanyJobs(): Promise<Record<string, string>>  // pagina com range() de 1000 em 1000
getOrderVisitApprovalJobs(visitId: string): Promise<VisitApprovalJobs>

// utils/companyJobs.ts (puro)
jobById(dir: JobDirectory, jobId?: string | null): CompanyJob | undefined
jobOfUser(dir: JobDirectory, userId?: string | number | null): CompanyJob | undefined
jobOfMember(dir: JobDirectory, member: { userId: string | number; companyJobId?: string | null }): CompanyJob | undefined
nameWithCode(name: string, code?: string): string

// services/companies/jobDirectory.ts
EMPTY_JOB_DIRECTORY: JobDirectory
loadJobDirectory(): Promise<JobDirectory>              // nunca rejeita
```

- [ ] **Step 1: Testes que falham** (`utils/companyJobs.test.ts`, com `jobs` = LID id `1` e TEC-II id `2`, `userJobs = { '10': '2' }`):

```ts
it('membro usa o cargo registrado, não o atual', () => expect(jobOfMember(dir, { userId: 10, companyJobId: '1' })?.code).toBe('LID'));
it('registro sem cargo fica em branco', () => expect(jobOfMember(dir, { userId: 10, companyJobId: null })).toBeUndefined());
it('membro ainda não enviado (sem o campo) usa o atual', () => expect(jobOfMember(dir, { userId: 10 })?.code).toBe('TEC-II'));
it('nome sem código não ganha parênteses', () => { expect(nameWithCode('Ana')).toBe('Ana'); expect(nameWithCode('Ana', 'LID')).toBe('Ana (LID)'); });
```
`jobDirectory.test.ts`: `diretório vazio em caso de erro` (mock do `dataService` rejeitando → `toEqual(EMPTY_JOB_DIRECTORY)`).
`companyJobsService.test.ts` (mock de `../core/supabase`): código gravado como `' tec-ii '` → `'TEC-II'` no insert e no update; erro `23505` → `Error('Já existe um cargo com este código nesta empresa.')`; `getUserCompanyJobs` com 1000 + 1 linhas devolve 1001 entradas; linha de visita com `ov_approved_company_job_id: 3` → `approved: '3'`, demais `null`.

- [ ] **Step 2:** `npx jest --config jest.config.cjs utils/companyJobs.test.ts services/companies` → FAIL (módulos inexistentes).
- [ ] **Step 3: Implementar.** Nos dois mapeamentos de equipe, `companyJobId: item.company_job_id === undefined ? undefined : item.company_job_id === null ? null : String(item.company_job_id)`. Acrescentar `getCompanyJobs`, `getUserCompanyJobs`, `getOrderVisitApprovalJobs` às leituras offline e as três ao pacote de campo (`tasks`).
- [ ] **Step 4:** Mesmo comando → PASS; depois a verificação completa (inclui `dataService.delegation.test` e testes offline).
- [ ] **Step 5: Commit** `feat(cargos): serviço, regras de exibição e leitura offline`

### Task 3: Cadastro em Ajustes

**Files:**
- Create: `views/Settings/Companies/CompanyJobsList.tsx` (+ `.test.tsx`), `views/Settings/Companies/CompanyJobFormModal.tsx`
- Modify: `app/routes.tsx`, `views/Settings/SettingsRouter.tsx` (lista de telas ~l.306, `case` ~l.688, gate), `App.tsx` (tipo `Screen` l.116, voltar ~l.1484, título ~l.3322), `views/Settings/AppSettings.tsx` (seção "Empresas")

**Interfaces — Consumes:** `dataService.getCompanies/getCompanyJobs/createCompanyJob/updateCompanyJob`. **Produces:** tela `company-jobs` (título `Cargos`), `CompanyJobsList: React.FC`.

- [ ] **Step 1: Testes que falham**, no molde de `AssetTagSubLocationsList.test.tsx`:
  - `sem empresa selecionada não lista nem permite criar`: aparece `Selecione uma empresa`; não existe botão `Novo Cargo`.
  - `lista só os cargos da empresa escolhida`: após selecionar a empresa A, aparece `LID` e não aparece o cargo da B.
  - `cria cargo na empresa selecionada`: `createCompanyJob` chamado com `{ companyId: '1', code: 'AUX', description: 'Auxiliar', isAvailable: true }`.
  - `mostra o erro do banco ao salvar`: rejeição com a mensagem de código repetido → `toast.error` com ela e o modal continua aberto.
- [ ] **Step 2:** `npx jest --config jest.config.cjs CompanyJobsList` → FAIL.
- [ ] **Step 3: Implementar** no padrão de `VehicleCostTypesList` (modal na própria tela, sem estado novo no `App.tsx`): `<select aria-label="Empresa">`, busca por código/descrição, selo Ativo/Inativo clicável, sem excluir. Salvar invalida `['company-jobs']`. Erros exibem `error.message`. Menu: item `Cargos` (ícone `work`, subtítulo `Cargos por empresa`). Rota protegida por gate de super admin igual ao `AuditTablesConfigGate`.
- [ ] **Step 4:** Teste → PASS; verificação completa.
- [ ] **Step 5: Commit** `feat(cargos): cadastro em Ajustes`

### Task 4: Hook, componente e perfil

**Files:**
- Create: `hooks/useJobDirectory.ts`, `components/ui/UserJobCode.tsx` (+ `.test.tsx`), `views/Users/ProfileJobField.tsx` (+ `.test.tsx`)
- Modify: `views/Users/ProfileScreen.tsx` (aba Organização ~l.1090, `handleCompanyChange`, `handleSave`), `services/users/usersService.ts` (`updateProfile` ~l.1196), `types/index.ts` (`User.companyJobId?: string`), `views/Settings/Users/UserViewScreen.tsx`

**Interfaces — Produces:**
```ts
useJobDirectory(): JobDirectory   // useQuery ['company-jobs','directory'], queryFn loadJobDirectory, staleTime e gcTime de 5 min,
                                  // cliente: useContext(QueryClientContext) ?? queryClient (testes sem provider)
UserJobCode: React.FC<{ userId?: string | number; member?: { userId: string | number; companyJobId?: string | null }; className?: string }>
ProfileJobField: React.FC<{ userId: string; companyId: string; value: string | undefined; onChange: (jobId: string) => void; disabled: boolean }>
```

- [ ] **Step 1: Testes que falham:**
  - `UserJobCode`: mostra `TEC-II` para o usuário; `member` com `companyJobId: null` não renderiza nada; usuário sem cargo → `container` vazio.
  - `ProfileJobField`: opções `Nenhum` e `LID - Líder`, só da empresa informada; inativo não aparece, exceto se for o vinculado; `value === undefined` mostra o cargo atual do diretório; escolher `Nenhum` chama `onChange('')`.
  - `ProfileScreen` — `não envia companyJobId se o campo não foi alterado`: salvar → payload de `updateProfile` com `companyJobId` `undefined`. Se montar a tela inteira exigir mocks demais, extrair a montagem do payload para uma função pura em `utils/companyJobs.ts` (`jobIdToSave(selection: string | undefined, isAdmin: boolean): string | undefined`) e testá-la: `(undefined, true) → undefined`, `('', true) → ''`, `('2', false) → undefined`.
  - `updateProfile`: `companyJobId: ''` grava `company_job_id: null`; `'2'` grava `2`; ausente não inclui a chave.
- [ ] **Step 2:** `npx jest --config jest.config.cjs UserJobCode ProfileJobField usersService companyJobs` → FAIL.
- [ ] **Step 3: Implementar.** Em `ProfileScreen`, estado `jobSelection: string | undefined` (`undefined` = não mexeu; o valor mostrado vem do diretório, sem depender do mapeamento de `User`). Trocar de empresa faz `setJobSelection('')`; trocar de usuário editado zera para `undefined`. `disabled={!isEditing || !isAdmin}`. Depois de salvar, invalidar `['company-jobs']`. No `UserViewScreen`: linha `Cargo` (ícone `work`, `código - descrição` ou `N/A`) e rótulo `Perfil / Cargo` → `Perfil de Acesso`.
- [ ] **Step 4:** Testes → PASS; verificação completa.
- [ ] **Step 5: Commit** `feat(cargos): cargo no perfil do usuário`

### Task 5: Código nas telas

**Files:** Modify: `components/ui/UserProfileHeader.tsx` (bloco do nome), `components/shell/HeroHeader.tsx` (linha da pílula de situação, ao lado do rótulo), `views/Users/ProfileScreen.tsx` (sob o nome ~l.970; membros e resultados de busca da equipe ~l.1200-1225), `views/Settings/Users/UserViewScreen.tsx` (sob o nome), `views/Users/UsersList.tsx`, `views/Settings/Users/AllUsersList.tsx`, `components/ordersVisits/OrderVisitCardDetail.tsx` e `OrderVisitCardDetailV2.tsx` (sob o primeiro nome do membro). Test: `components/ordersVisits/OrderVisitCardDetail.test.tsx`.

**Interfaces — Consumes:** `UserJobCode`.

- [ ] **Step 1: Teste que falha:** `equipe mostra o cargo registrado na visita` — diretório com atual `TEC-II`, membro com `companyJobId` de `LID` → aparece `LID`, não aparece `TEC-II` (v1 e v2).
- [ ] **Step 2:** `npx jest --config jest.config.cjs OrderVisitCardDetail` → FAIL.
- [ ] **Step 3: Implementar.** Nas visitas usar `<UserJobCode member={member} />`; nos demais, `userId={user.id}`. Estilo discreto, uma linha, `truncate` na largura `w-14` da equipe. Conferir se `UserProfileHeader` e `HeroHeader` são de fato renderizados pelo `Layout`; se o avatar com nome estiver em outro componente, aplicar nele e registrar.
- [ ] **Step 4:** Teste → PASS; verificação completa; conferir no `npm run dev` em largura de celular.
- [ ] **Step 5: Commit** `feat(cargos): código do cargo abaixo do nome`

### Task 6: Relatório de visita

**Files:**
- Create: `utils/visitReportJobs.ts` (+ `.test.ts`), `components/reports/VisitReportJobs.test.tsx`
- Modify: `components/reports/VisitReportDocument.tsx` (tipos ~l.420-490, `teamString` ~l.674, assinaturas ~l.1020, aprovações ~l.1055, estilos), `VisitReportPDFButton.tsx`, `BatchVisitReportPDFButton.tsx`

**Interfaces — Produces:**
```ts
buildVisitReportJobs(input: { visit: OrderVisit; team: OrderVisitTeam[]; approvals: VisitApprovalJobs | null; directory: JobDirectory }): {
  team: (OrderVisitTeam & { jobCode?: string })[];
  leader: { signerName?: string; signerJobCode?: string };
  approvals: { reportedUserJob?: string; revisedUserJob?: string; disapprovedUserJob?: string; approvedUserJob?: string; approvedFiledUserJob?: string }; // descrições
}
```
`VisitReportData.team[]` ganha `jobCode?`; `visit` ganha `leaderName?`, `leaderJobCode?` e os cinco `*UserJob?`. O PDF usa o `leader.signerName` em `leaderName`.

- [ ] **Step 1: Testes que falham.**
  - Lógica: líder = membro com `userId == visit.ovTeamLeadId`, senão o de `isLeader`; `signerName` = `visit.ovSignatureLeaderName`, senão o nome do membro, senão `visit.teamLeaderName`; `approvals: null` → todos `undefined`, mesmo com cargo atual no diretório; `approved: '1'` → `approvedUserJob: 'Líder'`; promoção no diretório não muda o resultado.
  - Documento (mock de `@react-pdf/renderer`: `Document/Page/View/Text/Image` viram elementos simples, `StyleSheet.create` identidade, `render` chamado com `{ pageNumber: 1, totalPages: 1 }`): aparece `João (LID), Maria (TEC-II)`; bloco do líder com `João` e `LID`; quadro com `Coordenador de Operações`; sem cargos, não há `(` na linha do responsável.
- [ ] **Step 2:** `npx jest --config jest.config.cjs visitReportJobs VisitReportJobs` → FAIL.
- [ ] **Step 3: Implementar.** Botões: carregar `loadJobDirectory()` (uma vez no lote) e `getOrderVisitApprovalJobs(visitId).catch(() => null)` por visita. Cada texto de cargo é um `Text` próprio, só quando houver. Ajustar o rodapé fixo para até 3 linhas de descrição: `paddingBottom` 220 → 260 e `bottom` das assinaturas 125 → 150.
- [ ] **Step 4:** Testes → PASS; verificação completa.
- [ ] **Step 5: Conferência visual:** gerar um PDF individual e um lote, com descrição de 60 caracteres nas cinco colunas, chat longo (várias páginas) e visita sem cargos; nada sobreposto. Ajustar os dois valores do passo 3 se preciso.
- [ ] **Step 6: Commit** `feat(cargos): cargo no relatório de visita`

### Task 7: Demais relatórios

**Files:**
- Modify: `components/reports/ResponsibleToolsDocument.tsx` e `ResponsibleToolsPDFButton.tsx`, `views/Tools/ResponsibleToolsView.tsx`, `views/Tools/UserToolsView.tsx`, `AssetLoanReportDocument.tsx` e `AssetLoanReportPDFButton.tsx`, `OrdersListDocument.tsx` e `OrdersListPDFButton.tsx`, `RequestsListDocument.tsx` e `RequestsListPDFButton.tsx`, `services/orders/ordersService.ts` (mapeamentos usados por `getOrdersFilters`, `getUnscheduledSS`, `getOpenSS`, `getCompletedSS`)
- Test: `components/reports/ReportsJobs.test.tsx`

**Interfaces — Produces:** `ResponsibleToolsPDFButton` ganha `userId: string`; documentos ganham `ResponsibleToolsDocument.userJobCode?: string`, `AssetLoanReportDocument.inspectorJobs?: { delivery?: string; return?: string }`, `OrdersListDocument.leaderJobs?` e `RequestsListDocument.leaderJobs?: Record<string, string>` (teamLeaderId → código). Todos com cargo **atual** (`jobOfUser`).

- [ ] **Step 1: Testes que falham** (mesmo mock da Tarefa 6), para cada documento: com cargo, o código aparece abaixo do nome; sem a prop, o texto atual não muda. Empréstimo: código nos cartões de vistoriador por `inspectorDeliveryUserId` / `inspectorReturnUserId`; no bloco de assinatura só quando o nome do assinante é igual ao do vistoriador; destinatário nunca.
- [ ] **Step 2:** `npx jest --config jest.config.cjs ReportsJobs` → FAIL.
- [ ] **Step 3: Implementar.** Botões chamam `loadJobDirectory()`. Garantir `teamLeaderId` em todos os mapeamentos de OS/SS citados e `team_leader_id` no `select` de `getUnscheduledSS` (confirmar que a coluna existe em `v_orders` e `v_orders_parent`; se faltar em `v_orders_parent`, parar e avisar o usuário). Solicitante fica sem cargo.
- [ ] **Step 4:** Testes → PASS; verificação completa; gerar um PDF de cada.
- [ ] **Step 5: Commit** `feat(cargos): cargo nos demais relatórios`
