# Assistente de divulgação

Desenho confirmado na conversa em 01/01/2027. O acesso começou só com o Super Admin e, no mesmo dia,
passou a uma permissão de perfil (`marketing_posts`), separada da que dá acesso à Comunidade (`community`).

**Objetivo:** transformar um serviço concluído em um post de LinkedIn, Instagram ou Comunidade do SIGES, para divulgar os
trabalhos da equipe e atrair contratantes, sem escrever cada texto do zero.

## Regras

- **Canal oferecido hoje:** só Comunidade do SIGES (pedido de 01/01/2027, "por enquanto"). LinkedIn e Instagram
  continuam no código e no banco; rascunhos antigos deles ainda abrem e podem ser concluídos. Para voltar a oferecê-los,
  basta a lista `CHANNELS` do `MarketingPostEditor`.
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
- **Local no post da Comunidade:** a publicação abre com "Unidade" e "Setor/Posição" de onde o ativo foi atendido,
  à vista no formulário. A linha que citar cliente não autorizado ou pessoa não entra. O rascunho guarda só o texto digitado.
- **Excluir:** o post da Comunidade e o registro em Divulgações saem juntos, seja qual for o lado em que a pessoa exclua
  (migration `20261312`). Em LinkedIn e Instagram, sai só o registro.
- **Já divulgado:** para quem pode divulgar, o relatório do ativo mostra no topo onde e quando o serviço já foi publicado,
  com link para o post. É só aviso: divulgar de novo continua permitido.
- **Tela Divulgações** (em Gestão): rascunhos e publicados. Marcar como publicado pede o link do post.
- **Canal Comunidade do SIGES** (só para quem também tem a permissão `community`): o formulário pede quem pode ver
  (minha empresa, minha equipe ou todos), limita o texto a 3.000 caracteres e, no lugar de copiar e baixar, tem
  **Publicar na Comunidade**. Vão o texto e a imagem 1200×1200 de antes e depois. Vale a mesma conferência. Por ser
  interna, o texto pode citar unidade, setor, local, código, série e números de OS e visita (pedido de 01/01/2027);
  nomes de pessoas, contatos, documentos, placas e o cliente não autorizado continuam bloqueados, e a IA segue sem
  receber nenhum deles. É preciso ter aceito as regras da Comunidade. O post fica em Publicados, com link para
  a publicação dentro do app. Um rascunho gera uma só publicação, mesmo se o envio for repetido. A IA escreve para a
  equipe interna, sem convite para contratar. No banco: migration `20261310`.
- Exige internet; não entra na fila offline.

## Alternativas

- **Worker próprio na Cloudflare (escolhida):** guarda a chave da IA no servidor, confere login e perfil, e
  repete o padrão do `r2-files`. Pede um deploy a mais.
- n8n: já em uso, mas os webhooks atuais não conferem login.
- IA direto do app: mais rápido de fazer, mas a chave fica exposta (item 5 do plano de segurança).

## Fora do escopo

Publicar direto no LinkedIn e no Instagram, agendar, aprovação por outra pessoa, vídeo, borrar fotos automaticamente, métricas
dos posts e migrar os outros usos de IA para o Worker.
