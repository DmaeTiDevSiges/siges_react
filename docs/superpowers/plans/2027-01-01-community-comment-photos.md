# Fotos nos comentários da Comunidade: plano

> Execução: superpowers:executing-plans, na própria sessão.

**Goal:** anexar até 4 fotos em um comentário da Comunidade.
**Architecture:** coluna `photos` em `community_comments`, com o mesmo bucket privado e Worker da publicação. No app, a escolha/envio e a
exibição de fotos saem do formulário e do cartão da publicação para peças comuns, usadas também no comentário.
**Spec:** `docs/superpowers/specs/2027-01-01-community-comment-photos-design.md`

## Global Constraints
- Até 4 fotos; texto de até 1.000 caracteres, opcional com foto. Editar muda só o texto.
- Migration aplicada antes do app; o app antigo continua comentando.

## Review Focus
- Limpeza diária: não apagar foto de comentário ativo nem denunciado (teste SQL).
- Bloqueio entre autor do comentário e leitor: foto negada (teste SQL).
- Resposta perdida e nova tentativa: devolve o mesmo comentário, sem "Foto inválida" nem duplicar (teste SQL).
- Uma foto falha no envio: texto e fotos ficam, e só a que falhou sobe de novo (teste de tela).
- Apagar o texto ao editar comentário com foto: aceito; sem foto, recusado (SQL e tela).

## Tarefas
- [x] **1. Banco:** `20261317_community_comment_photos.sql`, `_DOWN.sql` e `_TESTE.sql`. `fn_community_comment_save(bigint, bigint, text, bigint[],
  p_photos text[] DEFAULT '{}')` substitui a de 4 parâmetros. Conferir em Postgres local.
- [x] **2. Serviço:** `CommunityComment.photos: string[]`; `saveCommunityComment({ ..., photos?: string[] })` só manda `p_photos` com foto;
  `getCommentError({ body, photosCount })` em `utils/communityRules.ts`.
- [x] **3. Peças comuns, sem mudar a publicação:** `hooks/useChosenPhotos.ts`, `components/community/ChosenPhotos.tsx` (miniaturas e botão) e
  `components/community/CommunityPhotos.tsx` (grade e ampliação). Testes atuais da publicação passam sem alteração.
- [x] **4. Comentário:** `CommunityTextForm` recebe `photosUserId?: string`; `CommunityComments` recebe `currentUserId` e mostra as fotos.
- [x] **5. Conferência:** `npm run lint && npm test && npm run lint:eslint`; atualizar a spec da Comunidade e o aviso de reaplicar da 20261308.
