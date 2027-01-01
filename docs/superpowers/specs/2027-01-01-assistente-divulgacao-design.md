# Assistente de divulgação

Desenho confirmado na conversa em 01/01/2027. O acesso começou só com o Super Admin e, no mesmo dia,
passou a uma permissão de perfil (`marketing_posts`), separada da que dá acesso à Comunidade (`community`).

**Objetivo:** transformar um serviço concluído em um post de LinkedIn ou Instagram, para divulgar os
trabalhos da equipe e atrair contratantes, sem escrever cada texto do zero.

## Regras

- **Quem:** quem tem a permissão `marketing_posts` no perfil, nas divulgações da própria empresa, e o Super Admin,
  em todas. Nenhum perfil nasce com ela, e só o Super Admin pode dar. A mesma pessoa prepara e publica; não há fila de
  aprovação. O banco e o servidor da IA também conferem o perfil, não só a tela.
- **De onde:** botão **Divulgar** no relatório do ativo **aprovado**.
- **Entrada:** canal, uma foto de antes, uma de depois, resultado e prazo (os dois opcionais).
- **Texto:** a IA usa só o que está no relatório e nos campos preenchidos. O que faltar volta como
  pergunta; ela não inventa número, prazo nem resultado. O texto é sempre editável.
- **Dados sensíveis:** cliente, unidade, setor, local, código, série, máscaras de OS e visita, nomes de
  pessoas, placas, telefones, e-mails e CPF/CNPJ são retirados antes de ir para a IA e procurados de novo
  no texto final. Se algum aparecer, a liberação fica bloqueada até ser removido.
  Setor só conta quando tem número ("Poço 2"), porque costuma ter nome técnico ("Bombeamento"). O que foi
  achado só pelo formato ("SKF-6205" lembra uma placa) pode ser liberado pela pessoa.
- **Nome do cliente:** só entra se "Pode citar o nome do cliente" estiver marcado.
- **Conferência obrigatória:** cliente autorizou a divulgação; equipe autorizou o uso da imagem; EPI
  correto nas fotos; nada sensível nas fotos.
- **Saída, só após a conferência:** copiar o texto e baixar ou compartilhar a imagem de antes e depois com
  o logo da empresa executora. LinkedIn 1200×1200, lado a lado; Instagram 1080×1350, uma sobre a outra.
- **Tela Divulgações** (em Gestão): rascunhos e publicados. Marcar como publicado pede o link do post.
- Exige internet; não entra na fila offline.

## Alternativas

- **Worker próprio na Cloudflare (escolhida):** guarda a chave da IA no servidor, confere login e perfil, e
  repete o padrão do `r2-files`. Pede um deploy a mais.
- n8n: já em uso, mas os webhooks atuais não conferem login.
- IA direto do app: mais rápido de fazer, mas a chave fica exposta (item 5 do plano de segurança).

## Fora do escopo

Publicar direto nas redes, agendar, aprovação por outra pessoa, vídeo, borrar fotos automaticamente, métricas
dos posts e migrar os outros usos de IA para o Worker.
