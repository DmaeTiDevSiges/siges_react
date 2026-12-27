# Bloqueio de acesso do inativo (etapa 3 da revisão de usuários) — Plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: superpowers:subagent-driven-development ou superpowers:executing-plans, tarefa por tarefa. Os passos usam caixas (`- [ ]`).

**Objetivo:** quem está inativo não entra nem continua usando o SIGES, vê o motivo e não perde o que ainda não foi enviado.

**Arquitetura:** um gatilho em `public.users` copia a situação para `auth.users.banned_until`, que o serviço de login já respeita. O app confere a situação e troca o conteúdo por uma tela de acesso suspenso. Os inativos de hoje só são bloqueados depois, por uma função que primeiro lista e só aplica quando mandada.

**Tecnologias:** PostgreSQL (Supabase self-hosted, GoTrue v2.182.1), React 19 + TypeScript, Capacitor, Jest + Testing Library, PGlite para o teste local do banco.

**Spec:** `docs/superpowers/specs/2026-12-27-revisao-periodica-usuarios-design.md`, seção "Bloqueio de acesso", etapa 3.

## O que foi conferido
- **Hoje o inativo não é barrado:** nem o app nem o login leem `status_id = 3`.
- **Login instalado (v2.182.1, código-fonte):** com `banned_until` no futuro, recusa a entrada, a renovação e os links de e-mail com `error_code = user_banned`. `GET /user` não recusa: a sessão aberta vale até o token vencer.
- A recusa vem **antes** da conferência da senha: quem souber o e-mail de um inativo vê que ele está suspenso. Aceito.
- A fila offline não é apagada ao sair e não é enviada sem sessão (`syncEngine`).
- Só a Revisão da equipe impede inativar quem está em visita; a lista de usuários e o Perfil não impedem.
- `workers/hermes-mcp` pode entrar com e-mail e senha de um usuário do SIGES: se essa conta estiver inativa, o serviço para.

## Restrições globais
- Fora desta etapa: prazos, avisos e inativação automática (etapa 4), que só precisará gravar `status_id = 3`.
- Situações: 1 = em análise (continua entrando), 2 = ativo, 3 = inativo.
- Texto exato: "Seu acesso está suspenso. Fale com o administrador da sua empresa."
- Data do bloqueio: `2999-12-31 00:00:00+00`, nunca `infinity` (o GoTrue não lê). Reativar só limpa essa data; outro bloqueio existente é preservado.
- Inativar quem está em visita (`is_ov_in_progress` ou `ov_id_in_progress > 0`) é recusado em qualquer tela.
- Inativação manual vale também para administradores. A preservação do super administrador é só da rotina (etapa 4).
- Migrations são aplicadas pelo usuário. Aplicar a `20261294` **não** bloqueia ninguém que já esteja inativo.
- `dataService` é só fachada; método novo fica fora de `OFFLINE_READ_METHODS`. Cores por token, sem texto ≤ 10 px.
- Push, publicação e APK só com autorização. Não incluir `public/app_version.txt` nem os PDFs de `docs/`.

## Foco de revisão
1. Visita iniciada sem internet por quem foi inativado: com o token válido, a pessoa termina a visita; com o token vencido, o login recusa a renovação e a tela aparece. Nada se perde (Tarefas 2 e 3).
2. Conexão ruim ou conferência que falha: nunca mostra "suspenso" por engano nem derruba a sessão (Tarefa 2).
3. Reativação com a tela aberta: o app volta sozinho se a sessão ainda vale; se não, basta entrar de novo (Tarefas 2 e 3).
4. Aparelho compartilhado: a suspensão de uma pessoa não aparece para a próxima que entrar (Tarefa 2).
5. Usuário sem login, ou cujo `uuid` muda no primeiro login: o bloqueio acompanha o login certo e gravar o cadastro não falha (Tarefa 1).

---

### Tarefa 1: Banco

**Arquivos (em `dev/supabase/migrations/`):**
- Criar: `20261294_users_access_block.sql`, `20261294_users_access_block_DOWN.sql`, `20261294_users_access_block_TESTE.sql`

**Interfaces — produz:**
- `fn_users_access_sync()`: gatilho `trg_users_access_sync`, AFTER INSERT OR UPDATE OF `status_id`, `uuid`.
- `fn_users_access_guard_visit()`: gatilho `trg_users_access_guard_visit`, BEFORE UPDATE OF `status_id`; recusa com ERRCODE `23514` e "A pessoa está com uma visita em andamento e não pode ser inativada."
- `fn_users_access_apply(p_simulate boolean DEFAULT true) RETURNS TABLE(user_id bigint, name text, company text, is_admin boolean, is_admin_super boolean, last_sign_in_at timestamptz, last_online_at timestamptz, action text)`.
  - Lista os inativos. `action`: `BLOQUEAR`, `EM VISITA` (não bloqueia), `SEM LOGIN` ou `JÁ BLOQUEADO`.
  - Só com `false` grava, e apenas nas linhas `BLOQUEAR`.

Todas `SECURITY DEFINER`, `search_path = public, pg_temp`, sem EXECUTE para PUBLIC, `anon`, `authenticated`.

- [ ] **Passo 1: escrever o TESTE**, em transação com ROLLBACK e usuários próprios, no formato da `20261292_..._TESTE`. Um `ASSERT` por caso:
  - 2→3: `banned_until = '2999-12-31 00:00:00+00'`; 3→2 e 3→1: `NULL`.
  - 2→3 em visita: erro `23514`, situação e login intactos.
  - 3→2 com `banned_until` de outra data: preservada.
  - Inativo sem linha em `auth.users`: grava sem erro.
  - `uuid` de um inativo trocado: o novo login fica bloqueado.
  - Mudar outro campo de um inativo antigo não o bloqueia.
  - `apply(true)` não altera nada; `apply(false)` bloqueia só `BLOQUEAR`; repetir devolve `JÁ BLOQUEADO`.
  - `authenticated` chamando `fn_users_access_apply`: `insufficient_privilege`.
- [ ] **Passo 2: rodar no PGlite sem a migration.** Esperado: falha por função inexistente.
- [ ] **Passo 3: escrever a migration e o DOWN.** Idempotente. O DOWN remove gatilhos e funções e limpa apenas `banned_until = '2999-12-31 00:00:00+00'`.
- [ ] **Passo 4: rodar no PGlite** migration 2x, TESTE, TESTE da 20261293, DOWN, migration, TESTE. Esperado: tudo passa.
- [ ] **Passo 5: commit** `feat(usuarios): bloqueio de login do inativo`.

### Tarefa 2: Situação de acesso no app

**Arquivos:**
- Criar: `services/core/accessSuspension.ts`, `hooks/useAccessCheck.ts`, com testes ao lado
- Modificar: `services/core/supabase.ts`, `services/users/usersService.ts`, `services/dataService.ts`

**Interfaces — produz:**
```ts
// accessSuspension.ts
export const ACCESS_SUSPENDED_MESSAGE: string;
export const markAccessSuspended: () => void;
export const clearAccessSuspended: () => void;
export const isAccessSuspended: () => boolean;
export const subscribeAccessSuspension: (cb: () => void) => () => void;
export const withSuspensionDetection: (baseFetch: typeof fetch) => typeof fetch;
export const shouldShowSuspended: (i: { statusId?: number; hasOpenVisit: boolean; hasUser: boolean; isMarked: boolean; isImpersonating: boolean }) => boolean;
// usersService / dataService
getMyStatusId(): Promise<number | null>; // null = não foi possível saber
// useAccessCheck.ts
export const useAccessCheck: (p: { userUuid?: string; statusId?: number; onChange: () => void }) => void;
```

Regras (ajustadas na revisão final: marca só em memória; `useSuspensionHold` segura a tela até o início de visita feito sem internet chegar ao servidor):
- `withSuspensionDetection` marca só quando `/auth/v1/token?grant_type=refresh_token` responde `error_code = user_banned`, lendo um `clone()` da resposta. Resposta 2xx de `/auth/v1/token` limpa a marca.
- `shouldShowSuspended`: falso ao entrar na conta de outro (`isImpersonating`). Com usuário carregado, `statusId === 3 && !hasOpenVisit`. Sem usuário, vale `isMarked`.
- `getMyStatusId` usa `readStoredSessionUserId()` e lê só `status_id` de `users`.
- `useAccessCheck` confere ao voltar ao primeiro plano (`resume` no app, `visibilitychange` no navegador) e ao reconectar, no máximo uma vez a cada 30 s; chama `onChange` só se o valor for diferente e não nulo. Abertura e tempo real já são cobertos por `loadUser`.

- [ ] **Passo 1: testes que falham**
  - `renovação recusada por user_banned marca a suspensão e devolve a resposta intacta`
  - `400 por outro motivo, 5xx e queda de rede não marcam`
  - `login recusado com user_banned não marca` (aparelho compartilhado)
  - `login aceito limpa a marca`
  - `shouldShowSuspended`: tabela com inativo, inativo em visita, ativo com marca antiga, sem usuário com e sem marca, entrada na conta de outro
  - `useAccessCheck`: situação mudou chama `onChange`; igual, nula ou erro não chama; dois retornos em 30 s fazem uma consulta; reconexão confere
- [ ] **Passo 2: rodar.** `npx jest --config jest.config.cjs accessSuspension useAccessCheck`. Esperado: falha por módulo inexistente.
- [ ] **Passo 3: implementar.** Em `supabase.ts`, a detecção envolve o `createTrackingFetch`.
- [ ] **Passo 4: rodar de novo.** Esperado: passa.
- [ ] **Passo 5: commit** `feat(acesso): app reconhece usuário suspenso`.

### Tarefa 3: Tela de acesso suspenso

**Arquivos:**
- Criar: `views/System/AccessSuspendedScreen.tsx` e `.test.tsx`
- Modificar: `app/routes.tsx`, `App.tsx`

**Interfaces:**
- Consome: Tarefa 2; `confirmLogoutWithOfflineQueue()`, `getOfflineSyncState()`, `dataService.signOut(uuid, hasActiveVisit)`.
- Produz: `AccessSuspendedScreen: React.FC<{ userUuid?: string }>`.

A tela mostra `ACCESS_SUSPENDED_MESSAGE` e só o botão "Sair". Com itens na fila, acrescenta: "Há N alterações feitas sem internet guardadas neste aparelho. Elas serão enviadas quando seu acesso for liberado e você entrar de novo." (singular com 1). "Sair" pede a confirmação da fila, limpa a marca e chama `signOut(userUuid, false)`.

No `App.tsx`:
- `isSuspended` por `shouldShowSuspended`; a tela entra depois do carregamento e da redefinição de senha, antes de `!currentUser`.
- Suspenso não é rastreado nem baixa dados: `useLocationTracker` recebe líder falso e `setOfflineAutoSyncUser` recebe `null`.
- `useAccessCheck` chama `loadUserRef.current`.

- [ ] **Passo 1: testes que falham**
  - `mostra a mensagem e nenhum botão além de Sair`
  - `avisa das alterações guardadas`, com 1 e com 3
  - `sair com pendências mantém a fila no aparelho` (fila real; `signOut` simulado apenas na rede)
  - `desistir da confirmação não sai`
  - `sem sessão, sair ainda limpa a marca e volta ao início`
- [ ] **Passo 2: rodar.** `npx jest --config jest.config.cjs AccessSuspendedScreen`. Esperado: falha por módulo inexistente.
- [ ] **Passo 3: implementar a tela e as ligações do `App.tsx`.**
- [ ] **Passo 4: rodar os testes e `npm run lint`.** Esperado: passa.
- [ ] **Passo 5: commit** `feat(acesso): tela de acesso suspenso`.

### Tarefa 4: Mensagens no login e ao inativar

**Arquivos:**
- Modificar: `public/about.html`, `views/Users/LoginScreen.tsx`, `views/Settings/Users/AllUsersList.tsx`, `views/Users/ProfileScreen.tsx`
- Testar: `tests/landing/about.test.ts`, `views/Users/LoginScreen.test.tsx`, `views/Settings/Users/AllUsersList.test.tsx` (criar os que não existirem)

- [ ] **Passo 1: testes que falham**
  - Landing e `LoginScreen`: `error_code`/`code` `user_banned` mostra o texto de suspensão; senha errada continua "Usuário ou senha inválidos."
  - Lista de usuários: erro `23514` mostra a mensagem do banco e mantém a pessoa como ativa; outro erro mantém "Erro ao atualizar status."
- [ ] **Passo 2: rodar os três arquivos.** Esperado: os casos novos falham.
- [ ] **Passo 3: implementar.** No Perfil, o mesmo tratamento do `23514` no aviso de erro ao salvar.
- [ ] **Passo 4: rodar a verificação completa:** `npm run lint && npm test && npm run lint:eslint`. Esperado: sem falhas.
- [ ] **Passo 5: commit** `feat(acesso): mensagens de suspensão no login e ao inativar`.

### Tarefa 5: Implantação acompanhada

Um passo de cada vez, com o comando pronto e o resultado esperado.

- [ ] **Passo 1:** aplicar a `20261294` e rodar o TESTE no SQL Editor.
- [ ] **Passo 2: lista dos inativos atuais:** `SELECT * FROM public.fn_users_access_apply(true) ORDER BY company, name;`. O usuário revisa e reativa quem ainda trabalha, com atenção a administradores, a quem entrou há pouco tempo e a contas usadas por serviços (hermes-mcp, n8n).
- [ ] **Passo 3: teste real com uma conta de teste**, com o app em desenvolvimento: inativar com o app aberto (a tela aparece), tentar entrar (recusa com a mensagem), reativar (entra). Conferir também a renovação recusada.
- [ ] **Passo 4:** com autorização, juntar à `main`, enviar ao GitHub e publicar. **A partir daqui os inativos da lista já veem a tela de suspensão**; por isso o passo 2 vem antes.
- [ ] **Passo 5:** com autorização, `SELECT * FROM public.fn_users_access_apply(false);` bloqueia o login dos inativos restantes.
- [ ] **Passo 6:** com autorização, gerar o APK com as etapas 1, 2 e 3. No APK antigo o bloqueio também vale, mas a pessoa volta ao login e lê "Usuário ou senha inválidos."

Para interromper: reativar a pessoa libera na hora; o DOWN desfaz todos os bloqueios de login criados aqui. A tela de suspensão só sai com a publicação da versão anterior.
