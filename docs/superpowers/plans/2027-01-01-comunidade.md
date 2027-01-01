# Comunidade — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** rede social interna com feed, reações, comentários, menções, elogios, perfil e moderação.

**Architecture:** tabelas `community_*` fechadas ao app; leitura e escrita só por funções `SECURITY DEFINER` que usam um único teste de visibilidade. Fotos em bucket R2 privado, servidas pelo Worker `r2-files` após consulta ao banco. O app usa `dataService` e TanStack Query.

**Tech Stack:** React 19, TypeScript, TanStack Query, Supabase (Postgres), Cloudflare Workers e R2, Jest.

**Spec:** `docs/superpowers/specs/2027-01-01-comunidade-design.md`

## Global Constraints

- Trabalhar em worktree própria: outra frente (divulgação) altera `services/dataService.ts` na pasta principal.
- Acesso: usuário com `status_id = 2` e permissão `view` na rota `community`, ou Super Admin.
- Empresa da pessoa = `COALESCE(cfg_teams.company_id, users.company_id)`, como em `fn_users_caller()`.
- Limites: publicação 3.000 caracteres e 4 fotos; comentário 1.000 caracteres; página de 20.
- Notificação sem trecho do texto e com `user_to_whatsapp` nulo.
- Datas no banco: `timezone('America/Sao_Paulo', now())`. Na tela: `formatRelativeTime`.
- Textos em pt-BR; imports relativos; componentes de `components/ui`; exclusão sempre em `ConfirmDeleteModal`.
- Migration aplicada à mão pelo usuário. Ordem: migration, Worker, app. Não publicar o app com a Comunidade sem a tarefa 6.
- Antes de cada commit: `npm run lint && npm test && npm run lint:eslint`.

## Review Focus

- Foto pedida por quem não vê a publicação, ou depois de excluída: recusada (tarefas 1 e 2).
- Pessoa sem equipe ou sem empresa: a opção não aparece, e o banco também recusa (tarefas 1 e 4).
- Falha no envio da foto ou ao publicar: o texto e as fotos escolhidas permanecem (tarefa 4).
- Toque duplo em Publicar: cria uma só publicação (tarefa 4).
- Notificação de publicação já removida: mostra "Publicação não disponível", sem tela quebrada (tarefa 5).

---

### Task 1: Banco

**Files:** Create `dev/supabase/migrations/20261308_community.sql`, `_DOWN.sql` e `_TESTE.sql` (se 20261308 já existir, usar o próximo número livre)

**Interfaces — Produces** (todas com `GRANT` só para `authenticated`; erros `42501` sem acesso, `22023` dado inválido):
```sql
fn_community_feed(p_scope text, p_author_id bigint, p_before_id bigint) RETURNS jsonb  -- {pinned:[Post], posts:[Post]}
fn_community_post_get(p_post_id bigint) RETURNS jsonb                                   -- Post ou null
fn_community_post_create(p_client_uuid uuid, p_kind text, p_audience text, p_body text, p_photos text[], p_praised_user_id bigint, p_mention_ids bigint[]) RETURNS bigint
fn_community_post_update(p_post_id bigint, p_body text, p_mention_ids bigint[]) RETURNS void
fn_community_post_delete(p_post_id bigint) RETURNS void
fn_community_post_pin(p_post_id bigint, p_pinned boolean) RETURNS void
fn_community_react(p_post_id bigint, p_reaction text) RETURNS void                       -- null remove
fn_community_comments(p_post_id bigint) RETURNS jsonb                                    -- [Comment], antigos primeiro
fn_community_comment_save(p_comment_id bigint, p_post_id bigint, p_body text, p_mention_ids bigint[]) RETURNS bigint
fn_community_comment_delete(p_comment_id bigint) RETURNS void
fn_community_people(p_query text, p_audience text, p_post_id bigint) RETURNS jsonb       -- até 8 pessoas que podem ver
fn_community_profile(p_user_id bigint) RETURNS jsonb                                     -- Profile ou null
fn_community_report(p_post_id bigint, p_comment_id bigint, p_user_id bigint, p_reason text, p_comments text) RETURNS boolean  -- um só alvo
fn_community_block(p_user_id bigint, p_blocked boolean) RETURNS void
fn_community_blocked() RETURNS jsonb                                                     -- [Person] que eu bloqueei
fn_community_rules_status() RETURNS boolean                                              -- aceitei a versão atual?
fn_community_rules_accept() RETURNS void
fn_community_photo_can_view(p_path text) RETURNS boolean
```
Chaves do JSON em snake_case, com os mesmos nomes dos campos TypeScript da tarefa 3. Exceção: a pessoa traz `img_file_path` e `img_file_name`, e o serviço monta `avatarUrl`.

- [ ] **Step 1: `_TESTE.sql`**, no molde da `20261304` (tudo desfeito com `ROLLBACK`). Casos:
  - sem permissão `community`, inativo ou sem login: feed recusado com `42501`;
  - COMPANY: colega da empresa vê; pessoa de outra empresa não vê; TEAM: só a equipe e o autor; ALL: todos os membros;
  - administrador vê e remove o que é da própria empresa, não o de outra; não fixa publicação ALL;
  - sem equipe, publicar em TEAM falha; sem empresa, COMPANY falha; corpo vazio sem foto, 3.001 caracteres e 5 fotos falham;
  - mesmo `p_client_uuid` duas vezes devolve o mesmo id e cria uma linha;
  - foto fora de `community/<meu id>/` é recusada ao publicar;
  - foto: quem vê a publicação recebe `true`; quem não vê, `false`; após excluir, `false` para todos;
  - segunda reação troca a primeira; `null` remove;
  - menção a quem não pode ver é ignorada; editar sem menção nova não avisa de novo; ninguém é avisado de ação própria;
  - elogio a si mesmo ou a quem não pode ver falha;
  - nenhum aviso tem `user_to_whatsapp` nem trecho do texto;
  - denúncia repetida devolve `false`; a do próprio conteúdo falha;
  - bloqueio vale nos dois sentidos para feed, comentários, perfil, foto, busca, menção, elogio e avisos; desbloquear desfaz; bloquear a si mesmo falha;
  - administrador que bloqueou alguém da própria empresa ainda vê e remove o conteúdo dessa pessoa;
  - sem aceite das regras, publicar, comentar e reagir falham com `42501` e a mensagem `'Aceite as regras da Comunidade para participar.'`; ler funciona;
  - denunciar pessoa grava uma vez; repetida devolve `false`;
  - `authenticated` não tem `SELECT` nas tabelas `community_*`.
- [ ] **Step 2: tabelas.** RLS ligada, sem política, `REVOKE ALL` de `PUBLIC, anon, authenticated`:
  - `community_posts`: `id`, `client_uuid` único, `author_id`, `company_id`, `team_id`, `kind` (`POST`/`PRAISE`), `audience` (`ALL`/`COMPANY`/`TEAM`, padrão `COMPANY`), `body`, `photos text[]`, `praised_user_id`, `is_pinned`, `is_deleted`, `deleted_user_id`, `created_at`, `edited_at`;
  - `community_comments`: `id`, `post_id`, `author_id`, `body`, `is_deleted`, `deleted_user_id`, `created_at`, `edited_at`;
  - `community_reactions`: chave (`post_id`, `user_id`), `reaction` (`CLAP`/`LOVE`/`IDEA`);
  - `community_mentions`: `post_id`, `comment_id` nulo, `user_id`, únicos por alvo;
  - `community_blocks`: chave (`blocker_id`, `blocked_id`), `created_at`; índice em `blocked_id`;
  - `community_rules_acceptances`: chave (`user_id`, `version`), `accepted_at`. Versão atual em `fc_community_rules_version()`, começando em 1.
  - Índices: `(company_id, id DESC)`, `(team_id, id DESC)`, `(author_id, id DESC)`, `comments(post_id, id)` e GIN em `photos`.
- [ ] **Step 3: rota `community`** em `cfg_routes` (`'/community'`, `'Comunidade'`, ícone `diversity_3`, `ON CONFLICT DO NOTHING`), sem marcar nenhum perfil.
- [ ] **Step 4: funções internas,** sem `GRANT` ao app: `fc_community_member(p_user_id bigint)` devolve pessoa, empresa, equipe e papéis, ou nada se não tiver acesso; `fc_community_can_view(p_user_id bigint, p_post_id bigint)` é o único teste de visibilidade, usado por todas as outras, e já considera o bloqueio, exceto para quem modera a publicação; `fc_community_is_blocked(a bigint, b bigint)` vale nos dois sentidos e filtra também comentários, perfil e busca.
- [ ] **Step 5: funções públicas** da lista acima. `p_scope`: `all` = tudo que posso ver; `company` e `team` comparam com a empresa e a equipe gravadas na publicação. `pinned` só vem com `p_before_id` nulo e sem autor; `posts` não repete as fixadas.
- [ ] **Step 6: notificações** em `users_notifications`, com `table_id` = id da publicação. Tipos: `community_mention`, `community_praise`, `community_comment`, `community_report`. Uma pessoa recebe no máximo um aviso por ação; menção vence comentário.
- [ ] **Step 7: denúncia.** Em `content_reports`, aceitar `POST`, `COMMENT` e `USER` em `source` e criar `community_post_id` e `community_comment_id` (em `USER`, a pessoa vai em `author_id` e o nome em `content`), com índices únicos por denunciante. Avisar Super Admins e administradores da empresa do autor que tenham acesso, nunca o autor.
- [ ] **Step 8: `_DOWN.sql`** remove funções, tabelas, rota, acessos dela e denúncias da Comunidade, e restaura o `CHECK` original.
- [ ] **Step 9:** commit `feat(comunidade): banco`. Pedir ao usuário que aplique a migration e rode o `_TESTE.sql`; esperado: nenhum erro.

### Task 2: Fotos privadas

**Files:** Modify `workers/r2-files/src/index.ts`, `workers/r2-files/wrangler.toml`, `services/media/r2Service.ts` · Create `services/community/communityPhotos.ts` · Test `workers/r2-files/src/index.test.ts`, `services/community/communityPhotos.test.ts`

**Interfaces — Consumes:** `fn_community_photo_can_view`. **Produces:**
```ts
// HTTP: PUT e GET /private/community/<userId>/<uuid>.<webp|jpg|png>, binding PRIVATE_BUCKET
uploadPrivateFile(file: File | Blob, path: string, onProgress?: (p: number) => void): Promise<void>  // r2Service
downloadPrivateFile(path: string): Promise<Blob>                                                      // r2Service
uploadCommunityPhoto(file: File, userId: string): Promise<string>   // communityPhotos: comprime e devolve o caminho
```

- [ ] **Step 1: testes do Worker que falham:** PUT na pasta de outro usuário → 403; nome fora do padrão → 403; arquivo existente → 409; tipo que não é imagem → 415; GET com o banco respondendo `false` ou com erro → 404, sem ler o bucket; GET com `true` → 200 e `Cache-Control: private, no-store`; `DELETE` → 404; `/objects/community/1/a.webp`, `/copy` e `/trash` com esse caminho → 403; nenhuma dessas rotas usa `BUCKET`.
- [ ] **Step 2:** `npx jest --config jest.config.cjs workers/r2-files` → falha.
- [ ] **Step 3: implementar** reaproveitando `authenticate` e o limite de tamanho. O GET consulta o RPC com o token da pessoa, sem cache.
- [ ] **Step 4: serviço do app,** com teste: o caminho segue `community/<id>/<uuid>.<ext>` e a extensão corresponde ao arquivo comprimido. Usar `compressForUpload`.
- [ ] **Step 5:** testes passam; commit `feat(comunidade): fotos em armazenamento privado`.
- [ ] **Step 6: publicar, com o aval do usuário:** `npx wrangler r2 bucket create siges-community`, sem domínio nem `r2.dev`; depois `npx wrangler deploy`. Conferir que GET sem login devolve 401.

### Task 3: Serviço, regras e permissão

**Files:** Create `types/community.ts`, `utils/communityRules.ts`, `services/community/communityService.ts` · Modify `services/dataService.ts`, `types/index.ts`, `services/core/notificationsService.ts` · Test `utils/communityRules.test.ts`, `services/community/communityService.test.ts`

**Interfaces — Produces:**
```ts
export type CommunityAudience = 'ALL' | 'COMPANY' | 'TEAM';
export type CommunityScope = 'all' | 'company' | 'team';
export type CommunityReaction = 'CLAP' | 'LOVE' | 'IDEA';
export interface CommunityPerson { id: string; name: string; avatarUrl: string | null; jobName: string | null; teamName: string | null; companyName: string | null }
export interface CommunityPost { id: string; kind: 'POST' | 'PRAISE'; audience: CommunityAudience; body: string; photos: string[]; author: CommunityPerson; praised: CommunityPerson | null; mentions: { id: string; name: string }[]; reactions: Record<CommunityReaction, number>; myReaction: CommunityReaction | null; commentsCount: number; isPinned: boolean; createdAt: string; editedAt: string | null; canEdit: boolean; canDelete: boolean; canPin: boolean }
export interface CommunityComment { id: string; postId: string; body: string; author: CommunityPerson; mentions: { id: string; name: string }[]; createdAt: string; editedAt: string | null; canEdit: boolean; canDelete: boolean }
export interface CommunityProfile { person: CommunityPerson; badges: { code: string; name: string; year: number; month: number }[] }
export interface CommunityPostInput { clientUuid: string; kind: 'POST' | 'PRAISE'; audience: CommunityAudience; body: string; photos: string[]; praisedUserId: string | null; mentionIds: string[] }

// communityService, todos também no dataService
getCommunityFeed(p: { scope: CommunityScope; authorId?: string; beforeId?: string }): Promise<{ pinned: CommunityPost[]; posts: CommunityPost[] }>
getCommunityPost(id: string): Promise<CommunityPost | null>
createCommunityPost(input: CommunityPostInput): Promise<string>
updateCommunityPost(id: string, body: string, mentionIds: string[]): Promise<void>
deleteCommunityPost(id: string): Promise<void>
pinCommunityPost(id: string, pinned: boolean): Promise<void>
reactToCommunityPost(id: string, reaction: CommunityReaction | null): Promise<void>
getCommunityComments(postId: string): Promise<CommunityComment[]>
saveCommunityComment(p: { id?: string; postId: string; body: string; mentionIds: string[] }): Promise<string>
deleteCommunityComment(id: string): Promise<void>
searchCommunityPeople(query: string, target: { audience: CommunityAudience } | { postId: string }): Promise<CommunityPerson[]>
getCommunityProfile(userId: string): Promise<CommunityProfile | null>
reportCommunityContent(p: { target: { postId: string } | { commentId: string } | { userId: string }; reason: ContentReportReason; comments?: string }): Promise<boolean>
setCommunityBlock(userId: string, blocked: boolean): Promise<void>
getCommunityBlocked(): Promise<CommunityPerson[]>
getCommunityRulesAccepted(): Promise<boolean>
acceptCommunityRules(): Promise<void>

// communityRules
getPostError(p: { body: string; photosCount: number; kind: 'POST' | 'PRAISE'; praisedUserId: string | null }): string | null
getAudienceOptions(user: { companyId?: string | null; teamId?: string | null }): { value: CommunityAudience; label: string }[]
applyReaction(post: CommunityPost, next: CommunityReaction | null): CommunityPost
getActiveMentionQuery(text: string, caret: number): string | null
splitMentions(body: string, mentions: { id: string; name: string }[]): { text: string; userId?: string }[]
```

- [ ] **Step 1: testes das regras que falham:**
  - `getPostError`: vazio sem foto → `'Escreva algo ou adicione uma foto.'`; 3.001 → `'O texto pode ter até 3.000 caracteres.'`; 5 fotos → `'Adicione até 4 fotos.'`; elogio sem pessoa → `'Escolha quem você quer elogiar.'`; só foto → `null`;
  - `getAudienceOptions`: sem equipe não traz TEAM; sem empresa não traz COMPANY; ordem COMPANY, TEAM, ALL;
  - `applyReaction`: trocar CLAP por IDEA ajusta os dois totais; remover nunca deixa total negativo;
  - `getActiveMentionQuery('oi @an', 6)` → `'an'`; `('a@b.com', 7)` → `null`;
  - `splitMentions` com "Ana" e "Ana Paula" marca o nome mais longo.
- [ ] **Step 2:** `npx jest --config jest.config.cjs utils/communityRules.test.ts` → falha; implementar; → passa.
- [ ] **Step 3: teste do serviço** com o supabase simulado: conversão dos nomes; gravar sem internet lança `'Sem conexão. Conecte-se à internet para usar a Comunidade.'`; a mensagem de erro do banco é repassada.
- [ ] **Step 4:** implementar o serviço e os proxies no formato de `docs/agents/arquitetura-servicos.md`. Ler `table_id` como `tableId` em `UserNotification`.
- [ ] **Step 5:** testes passam; commit `feat(comunidade): serviço e regras`.

### Task 4: Feed, publicação e comentários

**Files:** Create em `components/community/`: `CommunityPostCard.tsx`, `CommunityComposer.tsx`, `CommunityComments.tsx`, `MentionTextarea.tsx`, `PrivatePhoto.tsx`; `hooks/useCommunityFeed.ts`; `views/Community/CommunityFeed.tsx` · Test: um `.test.tsx` ao lado de `CommunityPostCard`, `CommunityComposer`, `CommunityComments` e `CommunityFeed`

**Interfaces — Consumes:** tarefas 2 e 3, `ReportContentButton`, `UserAvatar`, `PhotoViewer`, `ImageUploadSheet`, `useBackToClose`. **Produces:**
```ts
useCommunityFeed(p: { scope: CommunityScope; authorId?: string }): { pinned: CommunityPost[]; posts: CommunityPost[]; isLoading: boolean; error: Error | null; hasMore: boolean; loadMore(): void; refresh(): void }
CommunityPostCard: React.FC<{ post: CommunityPost; onOpenPost(id: string): void; onOpenProfile(userId: string): void }>
CommunityComments: React.FC<{ postId: string; onOpenProfile(userId: string): void }>
CommunityFeed: React.FC<{ currentUser: User; onOpenPost(id: string): void; onOpenProfile(userId: string): void }>
```
Chaves: `['community', 'feed', scope, authorId]`, `['community', 'post', id]`, `['community', 'comments', postId]`, `['community', 'photo', path]`.

- [ ] **Step 1: testes que falham:**
  - feed: filtros trocam a consulta; vazio mostra "Nenhuma publicação ainda"; erro mostra "Tentar de novo"; fixadas primeiro;
  - cartão: reagir atualiza na hora e volta atrás se falhar; Editar, Excluir e Fixar só com `canEdit`, `canDelete` e `canPin`; Excluir pede confirmação; Denunciar não aparece na própria publicação;
  - publicar: público inicial "Minha empresa"; toque duplo chama `createCommunityPost` uma vez; erro na foto ou ao publicar mantém texto e fotos; nova tentativa usa o mesmo `clientUuid` e não reenvia foto já enviada; menção apagada do texto não vai em `mentionIds`; trocar o público limpa o elogiado que não pode ver;
  - comentários: enviar, editar, excluir e denunciar; erro mantém o texto.
- [ ] **Step 2: implementar.** `useInfiniteQuery` no feed, com `beforeId` = último id de `posts`. `PrivatePhoto` baixa o arquivo, cria o endereço temporário e o libera ao desmontar. Texto exibido como texto puro, sem HTML. Botões de reação com `aria-pressed` e nome acessível.
- [ ] **Step 3:** testes passam; commit `feat(comunidade): feed, publicação e comentários`.

### Task 5: Navegação, publicação aberta e perfil

**Files:** Create `views/Community/CommunityPostScreen.tsx`, `views/Community/CommunityProfileScreen.tsx` · Modify `App.tsx`, `app/routes.tsx`, `app/screenRoutes.ts`, `app/screenBack.ts`, `types/index.ts`, `components/shell/Sidebar.tsx`, `components/shell/BottomNav.tsx`, `utils/helpGuides.ts` · Test ao lado das duas telas e nos testes existentes de `app/`

**Interfaces — Consumes:** tarefas 3 e 4. **Produces:** telas `community`, `community-post` (`/community/post/:communityPostId`, oculto `/community/post`) e `community-profile` (`/community/profile/:communityUserId`, oculto `/community/profile`); ids novos em `Selection`.

- [ ] **Step 1: testes que falham:** rotas vão e voltam com os ids e o modo oculto não os mostra; `community-post` sem publicação mostra "Publicação não disponível"; perfil mostra cargo, equipe, conquistas e publicações, e "Perfil não disponível" quando vier `null`; o menu só mostra Comunidade com `canView('community')` ou Super Admin.
- [ ] **Step 2: implementar.** `canEnterScreen` exige a permissão (sem derrubar enquanto as permissões carregam) e o id nas duas telas de detalhe. Em `handleNotificationClick`, os quatro tipos `community_*` abrem `community-post` com `tableId`; denúncia de pessoa vem sem `tableId`, então não abre tela: o aviso já traz o nome do denunciado. Nenhum aviso de denúncia traz quem denunciou.
- [ ] **Step 3:** testes passam; commit `feat(comunidade): navegação, perfil e notificações`.

### Task 6: Bloquear pessoa e regras de uso

**Files:** Create em `components/community/`: `CommunityRulesModal.tsx`, `BlockPersonModal.tsx`, `BlockedPeopleModal.tsx`; `hooks/useCommunityRules.ts` · Modify `CommunityPostCard.tsx`, `CommunityComposer.tsx`, `CommunityComments.tsx`, `views/Community/CommunityFeed.tsx`, `views/Community/CommunityProfileScreen.tsx` · Test ao lado de cada modal e do hook

**Interfaces — Consumes:** tarefas 3 a 5. **Produces:**
```ts
useCommunityRules(): { requireAcceptance(action: () => void): void; modal: React.ReactNode }  // executa a ação após o aceite
BlockPersonModal: React.FC<{ person: CommunityPerson; isOpen: boolean; onClose(): void }>
```

- [ ] **Step 1: testes que falham:** sem aceite, publicar, comentar ou reagir abre as regras; aceitar executa a ação pedida uma vez; fechar não executa nem perde o texto; com aceite, a janela não aparece; bloquear pede confirmação, some do feed e, no perfil, volta ao feed; erro ao bloquear mantém tudo e avisa; "Pessoas bloqueadas" lista, desbloqueia e mostra "Você não bloqueou ninguém"; Bloquear e Denunciar não aparecem no próprio perfil nem na própria publicação.
- [ ] **Step 2: implementar.** Texto das regras exatamente como na spec. Bloquear e desbloquear invalidam `['community']`.
- [ ] **Step 3:** testes passam; commit `feat(comunidade): bloquear pessoa e regras de uso`.

### Task 7: Botão na landing

**Files:** Modify `public/about.html`, `App.tsx` · Test `tests/landing/communityButton.test.tsx` (no molde de `tests/landing/suspendedLogin.test.tsx`)

**Interfaces — Consumes:** tela `community` (tarefa 5), modal de login da landing, chave `siges_after_login`. **Produces:** atributo `data-next` nos links `data-login`.

- [ ] **Step 1: testes que falham:** o destaque inicial tem "Entrar na Comunidade" ao lado de "Entrar no SIGES", com `href="/app#/community"`, `data-login` e `data-next="/app#/community"`; clicar nele abre o modal e, após o login, vai para `/app#/community`; no app Android/iOS, vai para `/#/community`; fechar o modal e usar "Entrar" leva ao destino normal, não à Comunidade; a tela pedida antes do login (`siges_after_login`) continua valendo para os botões "Entrar".
- [ ] **Step 2: implementar.** Botão secundário (contorno), para "Entrar no SIGES" seguir como ação principal; no celular, um abaixo do outro. O destino fica em memória, definido a cada abertura do modal, e vence `siges_after_login`.
- [ ] **Step 3:** quem entra por ele sem a permissão cai no painel inicial com o aviso `'Seu perfil ainda não tem acesso à Comunidade.'`; testar.
- [ ] **Step 4:** testes passam; commit `feat(landing): botão Entrar na Comunidade`.

### Task 8: Conferência e liberação

- [ ] **Step 1:** com a migration e o Worker no ar, testar no navegador e no celular com três contas: duas da mesma empresa e uma de outra. Conferir feed, foto, menção, elogio, denúncia, bloqueio, regras, fixar, excluir, modo escuro, botão voltar do Android e o botão da landing.
- [ ] **Step 2:** copiar o endereço de uma foto e abrir sem login; esperado: recusado.
- [ ] **Step 3:** `npm run lint && npm test && npm run lint:eslint && npm run build` → tudo passa.
- [ ] **Step 4:** o usuário marca a permissão Comunidade no perfil do grupo piloto; depois, nos demais.
