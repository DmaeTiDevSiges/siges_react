# Fotos nos comentários da Comunidade

**Situação:** aprovado em 01/01/2027. Complementa [a spec da Comunidade](2027-01-01-community-design.md).

**Objetivo:** responder a uma publicação mostrando uma foto (um serviço, um detalhe), e não só com texto.

## Regras

- Até 4 fotos por comentário, o mesmo limite da publicação. Com foto, o texto é opcional.
- Galeria ou câmera; miniaturas removíveis antes do envio. Se o envio falhar, texto e fotos continuam no campo, e a foto já
  enviada não sobe de novo.
- No comentário, miniaturas abaixo do texto; tocar amplia.
- Vê a foto quem pode ver o comentário (público da publicação e bloqueios).
- Editar muda só o texto. Comentário com foto pode ficar sem texto.
- Excluir esconde na hora; a foto é apagada do armazenamento depois de 30 dias, salvo se houver denúncia.
- Denúncia de comentário sem texto registra "(só fotos)".

**Fora do escopo:** trocar fotos ao editar, vídeo, comentar sem conexão.

## Abordagens

1. **Coluna `photos` em `community_comments` (escolhida):** igual à publicação; reaproveita envio, bucket privado e Worker.
2. Tabela separada de fotos: mais junções e permissões, sem ganho com até 4 fotos.
3. Armazenamento público: descartado; quem tivesse o link veria a foto.

## Banco (uma migration, aplicada antes do app)

- `community_comments`: `photos` (até 4) e `deleted_at`, preenchido ao excluir; texto vazio só com foto.
- `fn_community_comment_save` recebe `p_photos` com padrão vazio, para o app antigo continuar comentando. Valida o caminho como na
  publicação: pasta da própria pessoa e foto ainda não usada em publicação nem comentário.
- `fn_community_comments` devolve `photos`.
- `fn_community_photo_can_view` e `fn_community_photos_to_purge` passam a considerar as fotos de comentários. **Sem a segunda,
  a limpeza diária apagaria essas fotos depois de 30 dias.**
- `fn_community_report`: "(só fotos)".

O Worker `r2-files` não muda: ele já pergunta ao banco quem vê e o que apagar.

## Limite conhecido

O app antigo não mostra as fotos; comentário só com foto aparece vazio nele.
