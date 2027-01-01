# Comunidade — aviso de reação ao autor

Aprovado na conversa em 01/01/2027. Complementa `2027-01-01-community-design.md`, que dizia "Reação não avisa".

**Objetivo:** o autor saber pelo sininho, no canto superior direito, que alguém interagiu com a publicação.
Comentário já avisava; faltava a reação.

## Regras

- Título "Nova reação", texto "Ana reagiu à sua publicação.". Tocar no aviso abre a publicação.
- Um aviso por pessoa em cada publicação. Trocar a reação não avisa de novo.
- Tirar a reação apaga o aviso ainda não lido.
- Não avisa reação na própria publicação nem de pessoa bloqueada.
- Reações anteriores à migration não geram aviso. Sem WhatsApp e sem trecho do texto.

## Alternativas

- **No banco, um aviso por pessoa (escolhida):** mostra quem reagiu e usa o que o app já tem. Muitas reações geram
  muitos avisos.
- No banco, agrupado por publicação ("Ana e mais 4 reagiram"): enche menos o sininho, mas exige atualizar o aviso a cada
  reação e mexer no app.
- Criado pelo app: o aviso se perde se a conexão cair, e as regras de bloqueio ficam no banco.

## Como

Migration `20261316`: nova versão de `fn_community_react`, com `_DOWN` e `_TESTE`. O app já abre qualquer aviso
`community_*` com publicação e não muda.
