# Verificação do celular por código (etapa 1 da revisão de usuários) — Plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: superpowers:subagent-driven-development ou superpowers:executing-plans, tarefa por tarefa. Os passos usam caixas (`- [ ]`).

**Objetivo:** comprovar o celular de um usuário com um código de 6 dígitos enviado ao WhatsApp, digitado pela própria pessoa ou pelo administrador.

**Arquitetura:** o app pede a verificação ao banco e recebe só um identificador. Ele passa o identificador a um webhook do n8n, que pede o código ao banco (gerado nesse momento, guardado só como hash), confere se o número tem WhatsApp, envia e registra o resultado. O app confirma o código por uma função do banco.

**Tecnologias:** PostgreSQL (Supabase self-hosted), n8n + Evolution 1.0.4, React 19 + TypeScript, TanStack Query, Jest.

**Spec:** `docs/superpowers/specs/2026-12-27-revisao-periodica-usuarios-design.md`, seção "Verificação do celular" e etapa 1.

## Restrições globais
- Fora desta etapa: tela de revisão, bloqueio de inativos, prazos e inativação.
- Código: 6 dígitos, validade 10 minutos, 5 tentativas; 1 minuto entre envios; 5 envios por dia por pessoa; 20 por dia por número. Envio com falha técnica não conta.
- Texto exato: `SIGES: o código de verificação de <nome> é <código>. Vale por 10 minutos. Informe-o somente no SIGES ou ao administrador da sua empresa.`
- O código em texto nunca volta ao app, não entra em `users_notifications` nem em tabela, e o fluxo do n8n não guarda execuções.
- O mesmo número pode ser verificado para várias pessoas; o código de uma não serve para outra.
- O número anterior continua valendo até o código ser confirmado.
- Pede e confirma: a própria pessoa, `is_admin` da mesma empresa efetiva, ou `is_admin_super`. Conferido no banco.
- Horários em São Paulo: `timezone('America/Sao_Paulo', now())`.
- Migrations são aplicadas pelo usuário. Criar ou ativar fluxo no n8n, push e publicação só com autorização.
- Nó Postgres do n8n na versão 2.4 (a 2.7 não é reconhecida pelo n8n instalado).
- `dataService` é só fachada, no formato de proxy do `CLAUDE.md`. Componentes de `components/ui`.
- Branch nova a partir de `main`, em worktree. Não incluir `public/app_version.txt` nem os PDFs de `docs/`.

## Foco de revisão
1. Salvar o Perfil depois da verificação reenvia o endereço de WhatsApp calculado: o verificado não pode ser sobrescrito (Tarefa 1).
2. Número trocado no Perfil: deixa de constar como verificado, sem ação extra (Tarefa 1).
3. Código colado com espaços ou hífen: aceito (Tarefa 3).
4. Webhook chamado duas vezes com o mesmo identificador: um só envio (Tarefa 1).
5. n8n fora do ar ou sem resposta: mensagem clara e o botão volta a funcionar (Tarefa 3).

---

### Tarefa 1: Banco

**Arquivos (em `dev/supabase/migrations/`):**
- Criar: `20261291_users_mobile_verification.sql`, `20261291_users_mobile_verification_DOWN.sql`, `20261291_users_mobile_verification_TESTE.sql`

**Produz:**
- `users_mobile_verifications(user_id bigint PRIMARY KEY → users ON DELETE CASCADE, mobile_digits text, whatsapp_jid text, verified_at timestamp, verified_by bigint, is_self boolean)`. `is_self` = a própria pessoa digitou.
- `users_mobile_verification_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id bigint, requested_by bigint, mobile_digits text, whatsapp_jid text, code_hash text, status text, attempts integer DEFAULT 0, created_at timestamp, expires_at timestamp)`. `status`: `PENDING`, `SENDING`, `SENT`, `NO_WHATSAPP`, `FAILED`, `CONFIRMED`, `REPLACED`.
- Para o app (`authenticated`):
  - `fn_mobile_verification_request(p_user_id bigint, p_mobile text) RETURNS uuid`. Erros com mensagem em português: `42501` sem permissão, `22023` número inválido, `P0001` limite atingido.
  - `fn_mobile_verification_confirm(p_request_id uuid, p_code text) RETURNS text`: `OK`, `WRONG`, `EXPIRED`, `LOCKED`. Pedido inexistente ou de quem não pode: `42501`.
  - `fn_mobile_verification_status(p_user_id bigint) RETURNS TABLE(is_verified boolean, verified_at timestamp, is_self boolean, shared_with text[], pending_request_id uuid, pending_mobile text, pending_expires_at timestamp)`. `shared_with` = nomes de usuários ativos com o mesmo número verificado, só para administradores; `pending_mobile` = número que recebeu o código.
- Para o n8n (só `service_role` e dono):
  - `fn_mobile_verification_claim(p_request_id uuid) RETURNS TABLE(request_id uuid, number text, msg text)`
  - `fn_mobile_verification_finish(p_request_id uuid, p_status text, p_jid text) RETURNS TABLE(status text)`
- Gatilho `trg_users_keep_verified_whatsapp` em `users`.

- [ ] **Passo 1: escrever o teste**, no padrão `BEGIN; DO $$ … RAISE EXCEPTION 'TESTE falhou: …' … $$; ROLLBACK;`, simulando logins com `set_config('request.jwt.claims', …, true)`, como na `20261260_..._TESTE.sql`. Casos:

| Caso | Esperado |
|---|---|
| Pessoa pede para si; admin da mesma empresa pede para ela; super pede | uuid |
| Colega comum, ou admin de outra empresa | `42501` |
| Número com 9 ou 12 dígitos | `22023` |
| `(51) 99999-8888` e `5551999998888` | mesmo `mobile_digits` = `51999998888` |
| Segundo pedido em menos de 1 minuto | `P0001` |
| 6º pedido do dia para a pessoa; 21º para o número | `P0001` |
| Pedidos `FAILED` | não contam no limite |
| Novo pedido após 1 minuto | o anterior vira `REPLACED` e seu código deixa de valer |
| `claim` | 1 linha, `number` = `5551999998888`, `msg` igual ao texto exato, código de 6 dígitos |
| `claim` repetido, ou pedido com mais de 2 minutos | 0 linhas |
| `code_hash` | diferente do código; o código não aparece em nenhuma coluna |
| Código certo | `OK`; `users.mobile`, `mobile_full`, `mobile_mask` e `mobile_whatsapp` atualizados; `mobile_whatsapp` = endereço informado em `finish` |
| Antes de confirmar | `users.mobile` ainda é o antigo |
| Código errado 5 vezes | `WRONG` quatro vezes e `LOCKED` na quinta; depois, o certo também dá `LOCKED` |
| Após 10 minutos | `EXPIRED` |
| Código já usado | `EXPIRED` |
| Pessoas A e B, mesmo número | as duas verificam; o código de A no pedido de B dá `WRONG`; `shared_with` de A traz B |
| Update em `users` reenviando o mesmo celular com outro `mobile_whatsapp` | o endereço verificado permanece |
| Update com celular novo | `is_verified` = false |
| `authenticated` lendo as tabelas ou executando `claim`/`finish` | sem privilégio |

- [ ] **Passo 2: rodar no Postgres descartável** (PGlite no scratchpad, com tabelas mínimas e `auth.uid()`/`auth.jwt()` simulados). Esperado: FALHA por função inexistente.

- [ ] **Passo 3: escrever a migration**, idempotente, em `BEGIN/COMMIT`, com `NOTIFY pgrst, 'reload schema'`. Decisões que os testes não determinam:
  - RLS ligada nas duas tabelas, sem políticas e sem privilégios para `anon`/`authenticated`; funções `SECURITY DEFINER`, `search_path = public, pg_temp`.
  - Verificado = existe linha em `users_mobile_verifications` com o mesmo número normalizado de `users.mobile`. Normalizar = só dígitos; com 12 ou 13 dígitos começando por 55, retirar o 55.
  - Código: 32 bits aleatórios de `gen_random_uuid()` módulo 1.000.000, com zeros à esquerda. Hash: `sha256(id || ':' || código)`.
  - `request` usa `pg_advisory_xact_lock` por pessoa e por número, para dois toques simultâneos não furarem os limites. `claim` e `confirm` travam a linha (`FOR UPDATE`).
  - `expires_at` começa a contar no `claim`.
  - `finish` só aceita `SENT`, `NO_WHATSAPP` ou `FAILED`, e só a partir de `SENDING`.
  - O gatilho roda `BEFORE INSERT OR UPDATE OF mobile, mobile_whatsapp` e troca `mobile_whatsapp` pelo endereço verificado quando o número é o mesmo.

- [ ] **Passo 4: rodar de novo.** Esperado: TESTE sem erro; migration aplicada duas vezes; DOWN e reaplicação sem erro.

- [ ] **Passo 5: commit**: `feat(usuarios): verificação do celular por código no banco`.

---

### Tarefa 2: Fluxo no n8n

**Arquivos:**
- Criar: `workflows/services_n8n_editor_2unk5k_easypanel_host_dmae_s/personal/SigesMobileVerification.workflow.ts`
- Modelos na mesma pasta: `SigesImpersonateUser.workflow.ts` (webhook com resposta do último nó) e `SigesLeaderPositionAlert.workflow.ts` (Postgres 2.4 e Evolution)

**Consome:** `claim` e `finish` da Tarefa 1.
**Produz:** `POST webhook/siges-mobile-verification`, corpo `{ "request_id": "<uuid>" }`, resposta `{ "status": "SENT" | "NO_WHATSAPP" | "FAILED" }`.

- [ ] **Passo 1: criar o fluxo** `SigesMobileVerification`, `active: false`, com `saveDataSuccessExecution: 'none'`, `saveDataErrorExecution: 'none'` e `saveManualExecutions: false`. Nós:
  1. **Webhook**, `responseMode: 'lastNode'`.
  2. **Claim** (Postgres): `claim($1::uuid)`, com o parâmetro em `queryReplacement`.
  3. **Has Request** (Filter): segue só com `number` preenchido.
  4. **Check Number** (Evolution, `chat-api` / `check-number`, instância `SIGES`), `onError: 'continueRegularOutput'`. O resultado vem em `data[0]`, com `exists` e `jid`.
  5. **Exists** (If): verdadeiro segue para **Send Code** (`messages-api`, `remoteJid` = `jid`, sem `retryOnFail`, `onError: 'continueRegularOutput'`); falso segue direto ao último nó.
  6. **Finish** (Postgres): `SENT` se o envio não teve erro; `NO_WHATSAPP` se `exists` é falso; `FAILED` nos demais casos.
- [ ] **Passo 2: validar** com `npx --yes n8nac skills validate <caminho>` e gerar o JSON com `n8nac convert`. Esperado: válido, só com o aviso do nó da Evolution.
- [ ] **Passo 3: commit**: `feat(usuarios): fluxo n8n que envia o código do celular`.

---

### Tarefa 3: Serviço e componente

**Arquivos:**
- Criar: `utils/mobileFields.ts` + `utils/mobileFields.test.ts`
- Criar: `services/users/mobileVerificationService.ts` + `.test.ts`
- Criar: `components/users/MobileVerification.tsx` + `.test.tsx`
- Alterar: `services/users/usersService.ts` (`createUser`, `updateProfile`, `updatePhoneNumber`), `services/dataService.ts`

**Produz:**
- `buildMobileFields(mobile: string, mask?: string): { mobile_full: string; mobile_mask: string; mobile_whatsapp: string } | null`
- `mobileVerificationService.getStatus(userId: string): Promise<MobileVerificationStatus>`, `.requestCode(userId: string, mobile: string): Promise<{ requestId: string; status: 'SENT' | 'NO_WHATSAPP' | 'FAILED' }>`, `.confirmCode(requestId: string, code: string): Promise<'OK' | 'WRONG' | 'EXPIRED' | 'LOCKED'>`
- Na fachada: `getMobileVerificationStatus`, `requestMobileVerification`, `confirmMobileVerification`
- `<MobileVerification userId mobile isOwn onVerified />`

- [ ] **Passo 1: testes de `buildMobileFields`**: `51999998888` → `mobile_full` `5551999998888` e `mobile_whatsapp` `555199998888@s.whatsapp.net`; `5133334444` → `555133334444@s.whatsapp.net` (hoje perde um dígito); 9 dígitos → `null`. Rodar: FALHA. Implementar, usar nos três pontos do `usersService` e rodar de novo, com os testes atuais de `usersService`: PASSA.
- [ ] **Passo 2: testes do serviço**: `requestCode` chama a função do banco e depois o webhook com `{ request_id }`; falha de rede ou resposta sem `status` → `FAILED`; `confirmCode('…', ' 482-913 ')` envia `482913`; erro do banco chega com a mensagem em português. Implementar com o `apiN8nService` e tempo limite de 30 s.
- [ ] **Passo 3: testes do componente**:
  - verificado mostra "Celular verificado" com a data (`formatDateInBrazil`); não verificado mostra "Enviar código";
  - depois do envio, aparecem o campo de 6 dígitos (`inputMode="numeric"`, `autoComplete="one-time-code"`), "Confirmar" e "Reenviar em 60 s";
  - textos: `NO_WHATSAPP` "Este número não tem WhatsApp."; `FAILED` "Não foi possível enviar o código. Tente de novo."; `WRONG` "Código incorreto."; `EXPIRED` "Código vencido. Envie outro."; `LOCKED` "Muitas tentativas. Envie outro código.";
  - `FAILED` reabilita o botão sem espera;
  - para o admin, "Também usado por Ana";
  - celular alterado na tela e ainda não salvo: envia o código para o número digitado;
  - sem internet: botão desabilitado com explicação;
  - pedido pendente ao abrir: já mostra o campo do código.
- [ ] **Passo 4: implementar o componente** com `useQuery` (`['mobile-verification', userId]`) e `useMutation`; ao confirmar, invalidar a consulta e chamar `onVerified`.
- [ ] **Passo 5: verificar e fazer commit**: `npm run lint && npm run lint:eslint` e os testes dos arquivos alterados. `feat(usuarios): componente de verificação do celular`.

---

### Tarefa 4: Encaixe nas telas

**Arquivos:**
- Alterar: `views/Users/ProfileScreen.tsx` (abaixo de "Telefone / Celular"), `App.tsx` (junto ao `ProfilePhotoReminder`)
- Criar: `components/users/MobileCodeNotice.tsx` + `.test.tsx`; `views/Users/ProfileScreen.mobile.test.tsx`

**Consome:** `<MobileVerification>` e `getMobileVerificationStatus`.

- [ ] **Passo 1: testes do Perfil**: aparece no próprio perfil e para o administrador no perfil de outro; não aparece para colega comum; após `onVerified`, o campo e o usuário recarregado mostram o número novo.
- [ ] **Passo 2: testes do aviso**: com pedido pendente, mostra "Digite o código enviado ao WhatsApp com final 8888"; não aparece sem pedido, com `blocked` ou depois de fechado para o mesmo pedido; consulta ao abrir e ao voltar ao app (`refetchOnWindowFocus`), sem consulta periódica.
- [ ] **Passo 3: implementar** e rodar os testes novos e os atuais do `ProfileScreen`: PASSA.
- [ ] **Passo 4: verificação completa**: lint, ESLint e Jest em paralelo. Commit: `feat(usuarios): verificação do celular no perfil`.

---

### Tarefa 5: Implantação acompanhada

Um passo de cada vez, com o comando pronto e o resultado esperado.

- [ ] **Passo 1:** aplicar a migration e rodar o TESTE no SQL Editor.
- [ ] **Passo 2:** importar o JSON no n8n, conferir as credenciais e, com autorização, ativar.
- [ ] **Passo 3: teste real**, com o app em desenvolvimento e o celular do próprio usuário: código chega e confirma; número sem WhatsApp mostra o erro; código errado é recusado. Conferir o formato real de `data[0]` da Evolution e que o n8n não guardou a execução. Repetir com um celular compartilhado.
- [ ] **Passo 4:** com autorização, publicar o app. O aparelho com versão antiga continua funcionando, só sem a verificação.

Para interromper: desativar o fluxo; o app mostra a falha no envio e o cadastro segue como antes.
