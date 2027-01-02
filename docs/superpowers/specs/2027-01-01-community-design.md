# Comunidade — rede social interna do SIGES

Desenho aprovado na conversa em 01/01/2027. Itens marcados com **(minha decisão)** foram definidos ao
escrever e podem ser corrigidos.

**Objetivo:** dar a quem usa o SIGES um lugar próprio e privado para publicar, comentar e reconhecer
colegas. O motivo de negócio não foi informado; a primeira versão é geral, sem foco em um público.

**Não substitui:** Avisos (comunicado oficial) e chat da visita (conversa de trabalho).

**Seria um fracasso se:** uma publicação ou foto aparecesse para quem não deveria ver.

## Regras

- **Feed:** por data, sem algoritmo. Filtros Todos, Minha empresa e Minha equipe. Fixadas no topo.
- **Publicação:** texto de até 3.000 caracteres e até 4 fotos; precisa ter um dos dois. **(minha decisão: limites)**
- **Quem vê:** todos, sua empresa (padrão) ou sua equipe. Empresa e equipe são as do autor ao publicar.
  Na equipe, vale a equipe atual de quem lê: quem muda de equipe deixa de ver as da anterior. O autor sempre vê.
  No assistente de divulgação, "Minha equipe" lista os integrantes com acesso, todos marcados; quem for desmarcado não
  vê a publicação, nem é avisado (migration `20261311`). Administrador da empresa e Super Admin sempre veem.
  O público não muda depois de publicar. **(minha decisão)**
- **Reações:** 👏, ❤️ e 💡; uma por pessoa em cada publicação. **(minha decisão: a lista)**
- **Comentários:** até 1.000 caracteres e até 4 fotos, sem respostas aninhadas (fotos: migration `20261317`).
- **Menção com @:** só sugere e avisa quem pode ver a publicação.
- **Elogio:** tipo de publicação dirigido a um colega, que precisa poder vê-la. Ninguém elogia a si mesmo.
- **Notificações:** menção, elogio, comentário e reação na sua publicação (reação: migration `20261316`). Só no sininho, sem
  WhatsApp e sem trecho do texto, porque a tabela de notificações hoje não restringe leitura.
- **Perfil:** foto, cargo, equipe, empresa, conquistas e as publicações que quem olha pode ver. Abre para
  pessoas da mesma empresa ou que tenham publicação visível. **(minha decisão)**
- **Moderação:** o autor edita e exclui o que é seu. O administrador remove e fixa o que é da própria empresa;
  publicação para todos só o Super Admin fixa. Denúncias avisam o Super Admin e os administradores da empresa do autor.
- **Acesso:** usuário ativo com a permissão `community` no perfil. Liberar aos poucos = marcar a permissão
  perfil a perfil. O Super Admin sempre tem acesso. O administrador
  da empresa também dá essa permissão, só aos perfis da própria empresa (migration `20261315`).
- **Página inicial do site:** botão "Entrar na Comunidade" ao lado de "Entrar no SIGES" (pedido em 01/01/2027).
  Abre o mesmo login e leva direto à Comunidade. Sem permissão, a pessoa cai no painel com um aviso. Vai ao ar
  junto com a Comunidade, não antes.
- **Segurança:** as tabelas ficam fechadas ao app; tudo passa por funções que conferem o acesso no banco.
- **Internet:** exige conexão; não entra na fila offline.

## Quem pode ver

Pedido em 01/01/2027 (migration `20261322`). As opções ao postar são **Público** (padrão), **Privado** e **Grupo**.
"Minha empresa" e "Minha equipe" saíram do app; as postagens antigas continuam com a visibilidade que tinham.

- **Privado:** quem posta pesquisa e escolhe de 1 a 200 pessoas, que recebem um aviso sem o texto. A lista é fixa.
- Administradores só veem uma postagem privada depois de uma denúncia dela ou de um comentário dela, e abrem pelo
  aviso da denúncia: ela não entra no feed deles. Sem vê-la, também não excluem. Não pode ser fixada.

## Grupos

Pedido em 01/01/2027 (migration `20261314`). Em "Quem pode ver", a opção **Grupo** usa grupos de pessoas criados por
quem publica, em Nova publicação e em Divulgar serviço.

- **Particular:** só quem criou vê, edita e exclui o grupo. A publicação mostra apenas "Grupo", sem nome nem lista.
- **Quem entra:** qualquer pessoa com acesso à Comunidade, de qualquer equipe ou empresa, até 200. Dá para desmarcar
  alguém só naquela publicação.
- **Lista fixa (escolhida):** a publicação guarda quem estava marcado ao publicar. Mudar ou excluir o grupo vale só para as
  próximas: quem entra depois não vê as antigas e quem sai continua vendo as que já via. A alternativa, a publicação
  acompanhar o grupo, abriria todas as antigas a quem fosse incluído.
- Autor, administrador da empresa do autor e Super Admin sempre veem. Bloqueios continuam valendo.

## Fotos

O armazenamento atual (`siges`) é público: quem tem o link abre sem login. As fotos da Comunidade vão para
um bucket separado, sem endereço público. O Worker de arquivos só entrega a foto depois de o banco confirmar
que a pessoa pode ver a publicação. Excluir a publicação bloqueia a foto na hora. O arquivo é apagado de vez 30 dias
depois, por uma limpeza diária do Worker, que também apaga foto enviada há mais de 30 dias e nunca publicada. Foto de
publicação denunciada (ou com comentário denunciado) fica guardada (migration `20261313`). As fotos de comentários seguem as
mesmas regras (migration `20261317`).

As fotos de **perfil** continuam onde estão hoje, com endereço público.

## Alternativas

- **Dentro do SIGES, com banco próprio (escolhida):** usa login, permissões, notificações e visual que já
  existem. Custa construir feed e moderação.
- Rede pronta de código aberto (Mastodon, HumHub): chega com mais recursos, mas pede outro servidor, outro
  login e outro app.
- Ampliar os Avisos: mais rápido, mas mistura comunicado oficial com conversa, e a tabela não tem
  comentários, reações nem público.

## Fora da primeira versão

Mensagens privadas, stories, vídeos, publicação sem internet, atualização instantânea (o feed e a publicação
aberta atualizam ao abrir, ao voltar para o app e a cada minuto com o app visível; o feed, também no botão Atualizar) e tela de denúncias.

## Exigências da Google Play

Conferido em 01/01/2027 em https://support.google.com/googleplay/android-developer/answer/9876937. A política vale
também para apps usados só dentro de uma empresa. Com menções, pede bloquear pessoas, denunciar conteúdo e
pessoas, e aceite das regras antes de publicar. Comportamento proposto:

- **Bloquear pessoa:** no cartão e no perfil. Os dois deixam de ver publicações, comentários e perfil um do outro, e
  não podem se mencionar nem se elogiar. Quem foi bloqueado não é avisado. Desbloqueia em "Pessoas bloqueadas", no menu
  da Comunidade. O bloqueio não esconde de um administrador o que ele precisa moderar.
- **Denunciar pessoa:** no perfil, com os mesmos motivos da denúncia de conteúdo.
- **Regras da Comunidade:** aceite único antes da primeira publicação, comentário ou reação. Ler não exige aceite. Se o
  texto mudar, o aceite é pedido de novo.

Texto das regras, **aprovado pelo usuário em 01/01/2027**:

> Este espaço é para quem trabalha com o SIGES. Trate todos com respeito. Não publique ofensa, assédio,
> discriminação, ameaça, conteúdo sexual ou violento, nem informação falsa. Não exponha dados pessoais, de clientes ou
> senhas, e só publique fotos de pessoas que concordaram. Os administradores podem remover publicações. Você pode
> denunciar conteúdo e bloquear pessoas a qualquer momento.
