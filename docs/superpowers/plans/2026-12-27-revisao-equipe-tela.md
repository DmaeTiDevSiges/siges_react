# Tela de revisão da equipe (etapa 2 da revisão de usuários) — Plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: superpowers:subagent-driven-development ou superpowers:executing-plans, tarefa por tarefa. Os passos usam caixas (`- [ ]`).

**Objetivo:** o administrador da empresa atualiza e confirma, numa tela só e com arrastar e soltar, equipe, integrantes, veículo favorito, celular, regime de trabalho e situação de cada pessoa.

**Arquitetura:** todas as regras ficam em funções do banco (empresa, completude, visita em andamento); a tela lê um quadro pronto por uma função e grava por outras. O arraste usa `@dnd-kit`, como na Programação Diária, e o celular usa o componente da etapa 1.

**Tecnologias:** PostgreSQL (Supabase self-hosted), React 19 + TypeScript, TanStack Query, `@dnd-kit/core`, Jest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-27-revisao-periodica-usuarios-design.md`, seções "A tela" e "Quem participa", etapa 2.

## Restrições globais
- Fora desta etapa: bloqueio de acesso do inativo (3); prazo, avisos, aviso no início do app e inativação automática (4). Nenhum texto da tela promete bloqueio ou prazo.
- Revisa: `is_admin` da mesma empresa efetiva (a da equipe; sem equipe, a do cadastro) ou `is_admin_super`, que escolhe a empresa. Conferido no banco.
- Super administrador não aparece no quadro. Administrador aparece, pode ser editado, mas não entra na contagem de confirmados nem precisa de confirmação.
- Completo = equipe, regime, expediente válido (início e fim informados e diferentes), dia de referência se `12X36`, celular verificado. Líder: também veículo favorito ou "Não usa veículo". Veículo de outra empresa, indisponível ou excluído conta como não definido.
- Confirmação vale 30 dias. Mudar equipe ou veículo fora da tela não a desfaz.
- Quem está em visita (`is_ov_in_progress` ou `ov_id_in_progress > 0`) não é movido nem inativado.
- Ninguém fica sem equipe. Mover pela tela é definitivo: zera `team_id_previous`.
- Situações: 1 = em análise, 2 = ativo, 3 = inativo.
- A tela exige internet: sem conexão, mostra o quadro já carregado sem permitir alterações. Os métodos novos ficam fora de `OFFLINE_READ_METHODS`.
- Horários: `timezone('America/Sao_Paulo', now())`; na tela, `formatDateInBrazil`.
- `dataService` é só fachada. Componentes de `components/ui`; inativar usa `ConfirmDeleteModal`. Toda ação de arrastar tem um botão equivalente.
- Migrations são aplicadas pelo usuário. Push e publicação só com autorização. Não incluir `public/app_version.txt` nem os PDFs de `docs/`.

## Foco de revisão
1. Pessoa que entrou em visita depois de a tela abrir: o banco recusa e o cartão volta à equipe de origem, com a mensagem (Tarefas 1 e 4).
2. Dois administradores ao mesmo tempo, ou pessoa que já mudou de empresa: a ação falha com mensagem clara e o quadro é recarregado (Tarefas 1 e 4).
3. Ficha aberta com alterações não salvas e celular verificado no meio: o que foi digitado não se perde (Tarefa 5).
4. Empresa com muitas equipes, ou no celular: "Mover" dá o mesmo resultado que arrastar, e rolar a tela não arrasta ninguém (Tarefa 4).
5. Veículo favorito que ficou indisponível: aparece como pendência, sem impedir salvar o resto (Tarefas 1 e 5).

---

### Tarefa 1: Banco

**Arquivos (em `dev/supabase/migrations/`):**
- Criar: `20261292_users_review.sql`, `20261292_users_review_DOWN.sql`, `20261292_users_review_TESTE.sql`

**Consome:** `fn_users_caller()`, `fn_mobile_digits(text)`, `fn_mobile_verification_can_manage(bigint)`, `users_mobile_verifications` (20261291).

**Produz:**
- `users_reviews(user_id bigint PRIMARY KEY → users ON DELETE CASCADE, has_no_vehicle boolean NOT NULL DEFAULT false, confirmed_at timestamp, confirmed_by bigint)`
- `users_reviews_events(id bigint identity, user_id bigint → users ON DELETE CASCADE, actor_id bigint NULL, event text, from_value text, to_value text, created_at timestamp)`. `event`: `CONFIRMED`, `TEAM`, `VEHICLE`, `STATUS`. `actor_id` nulo = rotina ou SQL.
- `fn_users_review_missing(p_user_id bigint) RETURNS text[]`, interna, com os códigos nesta ordem: `TEAM`, `REGIME`, `REFERENCE`, `SHIFT`, `MOBILE`, `VEHICLE`. Única fonte da regra de completude.
- Para `authenticated`:
  - `fn_users_review_board(p_company_id bigint DEFAULT NULL) RETURNS TABLE(user_id bigint, user_uuid uuid, name text, img_file_path text, img_file_name text, status_id int, is_team_leader boolean, is_admin boolean, is_self boolean, in_visit boolean, team_id bigint, home_team_id bigint, home_team_name text, vehicle_id bigint, vehicle_label text, vehicle_shared_with text[], has_no_vehicle boolean, mobile text, work_regime text, shift_reference_date date, shift_start time, shift_end time, missing text[], is_confirmed boolean, confirmed_at timestamp, confirmed_by_name text)`
  - `fn_users_review_teams(p_company_id bigint DEFAULT NULL) RETURNS TABLE(team_id bigint, code text, name text, is_available boolean)`
  - `fn_users_review_move(p_user_id bigint, p_team_id bigint) RETURNS void`
  - `fn_users_review_save(p_user_id bigint, p_team_id bigint, p_vehicle_id bigint, p_has_no_vehicle boolean, p_work_regime text, p_shift_reference_date date, p_shift_start time, p_shift_end time) RETURNS void`
  - `fn_users_review_confirm(p_user_ids bigint[]) RETURNS TABLE(user_id bigint, is_confirmed boolean, missing text[])`
  - `fn_users_review_activate(p_user_id bigint) RETURNS text[]`: `{}` = ativado e confirmado; senão, o que falta e nada muda.
  - `fn_users_review_inactivate(p_user_id bigint) RETURNS void`

- [ ] **Passo 1: escrever o TESTE**, no padrão da `20261291_..._TESTE.sql` (`BEGIN … ROLLBACK`, `pg_temp.login`). Casos:

| Caso | Esperado |
|---|---|
| Admin lê o quadro | só a própria empresa, sem super administradores; inclui situações 1, 2 e 3 |
| Admin passa outra empresa em `p_company_id`; usuário comum chama qualquer função | `42501` |
| Super com `p_company_id` | aquela empresa; sem parâmetro, a dele |
| Mover para equipe da empresa | `team_id` novo, `team_id_previous` nulo, evento `TEAM` com origem e destino |
| Mover emprestado para a equipe atual ("Tornar definitivo") | só `team_id_previous` zera |
| Mover emprestado para a de origem ("Devolver") | `team_id` = origem, `team_id_previous` nulo |
| Mover para equipe de outra empresa, inativa ou excluída | `22023` |
| Mover ou inativar quem está em visita | `23514` |
| Salvar com outra equipe quem está em visita; salvar sem mudar a equipe | `23514`; grava |
| Mover pessoa com situação 1 ou 3 | `22023` "Ative a pessoa para colocá-la em uma equipe." |
| Inativar a si mesmo | `42501` |
| Salvar líder com veículo e `has_no_vehicle = true` | `22023` |
| Salvar veículo de outra empresa ou indisponível | `22023`, exceto se for o que já estava gravado |
| Salvar `SEG_SEX` com data de referência | grava a data como nula |
| `missing`: um caso para cada código; líder sem veículo e sem "Não usa veículo" → `VEHICLE`; não líder sem veículo → nada | conforme a tabela de completude |
| Celular do cadastro diferente do verificado | `MOBILE` |
| Confirmar lista com um completo e um incompleto | completo confirmado; incompleto devolvido com `missing` e sem `confirmed_at` |
| Confirmar pessoa com situação 1 ou 3, ou administrador | não confirma |
| `confirmed_at` há 30 dias exatos e há 30 dias e 1 minuto | `is_confirmed` true e false |
| Ativar incompleto | lista do que falta; situação inalterada |
| Ativar completo | situação 2, confirmado, eventos `STATUS` e `CONFIRMED` |
| Update direto de `users.status_id` (lista de usuários atual) | evento `STATUS` com quem fez |
| Update de `users` sem mudar a situação | nenhum evento |
| Duas pessoas com o mesmo veículo favorito | `vehicle_shared_with` traz o nome da outra |
| `authenticated` lendo as tabelas, ou `anon` executando as funções | sem privilégio |

- [ ] **Passo 2: rodar no PGlite** (scratchpad, partindo de `mob.mjs` e aplicando antes a 20261120, a 20261256, a 20261260 e a 20261291). Esperado: FALHA por função inexistente.
- [ ] **Passo 3: escrever a migration**, idempotente, em `BEGIN/COMMIT`. Decisões que os testes não determinam:
  - RLS ligada nas duas tabelas, sem políticas e sem privilégios para `anon`/`authenticated`; funções `SECURITY DEFINER`, `search_path = public, pg_temp`.
  - Permissão: `fn_mobile_verification_can_manage` mais exigência de `is_admin` ou `is_admin_super` de quem chama; alvo super administrador é sempre recusado.
  - As funções de gravação travam a linha de `users` com `FOR UPDATE` antes de conferir visita, situação e empresa. `confirm` percorre os ids em ordem crescente, para não haver impasse entre dois administradores.
  - Eventos `TEAM`, `VEHICLE` e `CONFIRMED` são gravados pelas funções; `STATUS`, por gatilho `AFTER UPDATE OF status_id`, para registrar também as telas atuais (a etapa 4 usa a data da última ativação).
  - `save` serve a qualquer situação; `move` e `confirm`, só à situação 2.
- [ ] **Passo 4: rodar de novo.** Esperado: TESTE sem erro; migration duas vezes; DOWN e reaplicação sem erro; o TESTE da 20261291 continua passando.
- [ ] **Passo 5: commit**: `feat(usuarios): regras da revisão da equipe no banco`.

---

### Tarefa 2: Serviço e regras da tela

**Arquivos:**
- Criar: `services/users/usersReviewService.ts` + `.test.ts`
- Criar: `utils/usersReview.ts` + `.test.ts`
- Alterar: `services/dataService.ts`

**Produz:**
- Tipos em `usersReviewService.ts`: `ReviewMissing = 'TEAM' | 'REGIME' | 'REFERENCE' | 'SHIFT' | 'MOBILE' | 'VEHICLE'`; `ReviewPerson` (campos do quadro em camelCase, ids como `string`, `avatarUrl` pronto); `ReviewTeam { id; code; name; isAvailable }`; `ReviewBoard { teams: ReviewTeam[]; people: ReviewPerson[] }`; `ReviewPersonInput { teamId; vehicleId: string | null; hasNoVehicle; workRegime; shiftReferenceDate: string | null; shiftStart; shiftEnd }`.
- `usersReviewService`: `getBoard(companyId?: string): Promise<ReviewBoard>`, `move(userId: string, teamId: string): Promise<void>`, `save(userId: string, input: ReviewPersonInput): Promise<void>`, `confirm(userIds: string[]): Promise<{ userId: string; isConfirmed: boolean; missing: ReviewMissing[] }[]>`, `activate(userId: string): Promise<ReviewMissing[]>`, `inactivate(userId: string): Promise<void>`.
- Na fachada: `getUsersReviewBoard`, `moveUserReview`, `saveUserReview`, `confirmUsersReview`, `activateUserReview`, `inactivateUserReview`.
- Em `utils/usersReview.ts`:
  - `MISSING_LABEL: Record<ReviewMissing, string>`: "equipe", "regime de trabalho", "dia de referência do 12x36", "expediente", "celular verificado", "veículo favorito".
  - `buildReviewColumns(board: ReviewBoard, filter: 'pending' | 'confirmed' | 'all', search: string): ReviewColumn[]`, com `ReviewColumn { id: string; kind: 'team' | 'analysis' | 'inactive'; team?: ReviewTeam; people: ReviewPerson[]; acceptsDrop: boolean }`.
  - `reviewProgress(people: ReviewPerson[]): { confirmed: number; total: number }`.
  - `applyMove(board: ReviewBoard, userId: string, teamId: string): ReviewBoard`.

- [ ] **Passo 1: testes de `usersReview`**: líder no topo e os demais por nome; equipes por código; "Em análise" (só se houver alguém) e "Inativos" por último; equipe indisponível só aparece se tiver gente e não aceita soltar; o filtro não se aplica a "Em análise" e "Inativos"; a busca ignora acento e maiúsculas e mantém as colunas de equipe visíveis para receber alguém; `reviewProgress` conta só situação 2 que não seja administrador; `applyMove` não altera o objeto original e zera o empréstimo. Rodar: FALHA. Implementar: PASSA.
- [ ] **Passo 2: testes do serviço**: `getBoard` chama as duas funções e converte os campos; erro do banco chega com a mensagem em português; `save` envia nulo quando não há veículo. Rodar: FALHA. Implementar, com os proxies: PASSA.
- [ ] **Passo 3: commit**: `feat(usuarios): serviço da revisão da equipe`.

---

### Tarefa 3: Tela, rota e entrada em Ajustes

**Arquivos:**
- Criar: `views/Settings/Users/UsersReviewScreen.tsx` + `.test.tsx`; `components/users/review/ReviewColumn.tsx`; `components/users/review/ReviewPersonCard.tsx`
- Alterar: `app/routes.tsx`, `App.tsx` (tipo `Screen` e título "Revisão da equipe"), `views/Settings/SettingsRouter.tsx`, `views/Settings/AppSettings.tsx`

**Consome:** `getUsersReviewBoard`, `buildReviewColumns`, `reviewProgress`.
**Produz:** tela `users-review`; chave `['users-review', companyId]`; `<ReviewColumn column onOpenPerson onConfirmTeam onAddMember disabled>`; `<ReviewPersonCard person onOpen onMove disabled>`.

- [ ] **Passo 1: testes da tela**: mostra "32 de 40 confirmados"; abas Pendentes, Confirmados e Todos, abrindo em Pendentes; o cartão mostra regime e expediente ("Seg–Sex 08–18", "12x36 07–19"), veículo no do líder, selo "emprestado de <equipe>", "em visita", "administrador", e o que falta ("falta: celular verificado"); vazio, erro com "Tentar de novo" e carregando; sem internet, aviso e ações desabilitadas; o super administrador vê o seletor de empresa.
- [ ] **Passo 2: testes de acesso**: o item "Revisão da equipe" aparece em Ajustes só para `isAdmin` ou `isAdminSuper`; abrir `users-review` sem ser um deles volta para Ajustes (mesma forma do `AuditTablesConfigGate`).
- [ ] **Passo 3: implementar** com `useQuery` e as colunas em rolagem horizontal; no celular, uma coluna por largura de tela com parada na coluna. Rodar: PASSA.
- [ ] **Passo 4: commit**: `feat(usuarios): tela de revisão da equipe`.

---

### Tarefa 4: Mover, incluir, inativar e confirmar

**Arquivos:**
- Criar: `components/users/review/MovePersonModal.tsx`, `components/users/review/AddMemberModal.tsx`, `hooks/useUsersReviewActions.ts`, com testes `.test.tsx`
- Alterar: arquivos de tela da Tarefa 3

**Produz:**
- `useUsersReviewActions(companyId?: string)` → `{ move(person, teamId), confirm(people), inactivate(person), isPending }`.
- `<MovePersonModal person teams onClose onSelect(teamId) onInactivate>`; `<AddMemberModal team people onClose onSelect(person)>`.
- `resolveDrop(person: ReviewPerson, target: ReviewColumn): 'none' | 'move' | 'inactivate' | 'activate' | 'blocked'`, em `utils/usersReview.ts`.

- [ ] **Passo 1: testes de `resolveDrop`**: mesma equipe → `none`; outra equipe → `move`; Inativos → `inactivate`; de Inativos ou Em análise para equipe → `activate`; em visita, equipe que não aceita, "Em análise" como destino, ou a própria pessoa para Inativos → `blocked`.
- [ ] **Passo 2: testes das ações**:
  - mover muda a coluna na hora; se o banco recusar, a pessoa volta, a mensagem do banco aparece e o quadro é recarregado;
  - "Mover" pelo botão chama o mesmo método que o arraste, com os mesmos argumentos;
  - mover líder pede confirmação: "<equipe> ficará sem líder.", só quando não houver outro;
  - inativar pede confirmação em `ConfirmDeleteModal`, com "INATIVAR";
  - emprestado: o modal oferece "Tornar definitivo" e "Devolver à origem";
  - "+ Integrante" busca entre as pessoas da empresa fora daquela equipe; escolher alguém inativo abre a ficha;
  - "Confirmar equipe" confirma os completos e lista os demais: "Bruno: falta celular verificado".
- [ ] **Passo 3: implementar.** Sensores iguais aos de `OrdersDailyScheduleScreen` (mouse 6 px; toque só pela alça, 100 ms; teclado). `DragOverlay` no `body`. Rodar: PASSA.
- [ ] **Passo 4: commit**: `feat(usuarios): arrastar, incluir e confirmar na revisão da equipe`.

---

### Tarefa 5: Ficha da pessoa

**Arquivos:**
- Criar: `components/users/review/ReviewPersonSheet.tsx` + `.test.tsx`
- Alterar: `views/Settings/Users/UsersReviewScreen.tsx`

**Consome:** `<MobileVerification userId mobile savedMobile onVerified>`, `<WorkRegimeFields>`, `shiftReferenceDateToSave`, `dataService.searchVehicles`, `saveUserReview`, `confirmUsersReview`, `activateUserReview`.
**Produz:** `<ReviewPersonSheet person teams initialTeamId? onClose onSaved>`; `initialTeamId` = equipe onde a pessoa inativa foi solta.

- [ ] **Passo 1: testes**:
  - "Salvar" grava só a ficha; "Confirmar" salva e confirma; para inativo ou em análise, o botão é "Ativar e confirmar";
  - se faltar algo, a ficha continua aberta e lista o que falta;
  - 12x36 sem dia de referência: mensagem `SHIFT_REFERENCE_REQUIRED_MESSAGE` e nada é gravado;
  - marcar "Não usa veículo" limpa o veículo, e escolher um veículo desmarca;
  - veículo repetido: "Também é o favorito de Ana", sem impedir;
  - veículo indisponível: aparece como pendência, e dá para salvar o resto;
  - verificar o celular com outros campos alterados mantém esses campos;
  - fechar com alterações pede confirmação; clicar fora não fecha; o botão voltar do Android fecha a ficha.
- [ ] **Passo 2: implementar** com `Modal` (`closeOnBackdrop={false}`) e `Select` sem `pill`. Rodar: PASSA.
- [ ] **Passo 3: verificação completa**: `npm run lint`, `npm run lint:eslint` e as duas metades do Jest. Commit: `feat(usuarios): ficha da pessoa na revisão da equipe`.

---

### Tarefa 6: Implantação acompanhada

Um passo de cada vez, com o comando pronto e o resultado esperado.

- [ ] **Passo 1:** aplicar a `20261292` e rodar o TESTE no SQL Editor.
- [ ] **Passo 2: teste real** com o app em desenvolvimento e um administrador comum: abrir o quadro, mover alguém e devolver, completar uma ficha e confirmar. Conferir no celular (toque e rolagem) e no computador.
- [ ] **Passo 3:** com autorização, juntar à `main`, enviar ao GitHub e publicar.

Para interromper: retirar o item de Ajustes basta; o cadastro atual e o Perfil continuam funcionando sem a tela.
