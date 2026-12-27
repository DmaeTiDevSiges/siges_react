# Revisão periódica dos usuários pelo administrador da empresa

## Intenção
Manter confiáveis equipe e seus integrantes, veículo favorito, celular, regime de trabalho e situação dos usuários. O administrador de cada empresa confirma cada pessoa periodicamente; quem não for confirmado no prazo é inativado. Motivo presumido: avisos por WhatsApp e regras de expediente dependem desses dados (em 27/12/2026, de 43 líderes ativos, 16 estavam sem WhatsApp e 9 com regime ou expediente pendente).

## Metas
- Uma tela única para revisar a equipe toda, com arrastar e soltar.
- Celular comprovado por código enviado ao WhatsApp.
- Inativo de fato sem acesso ao SIGES.

## Fora do escopo
- Criar, excluir ou renomear equipes; mudar perfil, departamento ou empresa.
- Trocar o cadastro de usuário e o Perfil atuais, que continuam funcionando.
- Verificar e-mail; usar o código como segundo fator no login.

## O que não pode acontecer
- Uma empresa inteira perder o acesso sem aviso prévio.
- Alguém ser bloqueado no meio de uma visita ou perder dados ainda não sincronizados.
- Administrador ser inativado por falta de confirmação, ou super administrador ser inativado pela rotina por qualquer motivo.

## Quem participa
| Papel | Revisa | Pode ser inativado pela rotina |
|---|---|---|
| Administrador (`is_admin`) | Usuários da própria empresa | Só por falta de uso |
| Super administrador (`is_admin_super`) | Não é cobrado; vê a situação de todas as empresas | Não |
| Demais usuários ativos (`status_id = 2`) | — | Sim |
| Em análise (`status_id = 1`) | — | Não; aparecem para o admin ativar |

Empresa = empresa efetiva: a da equipe e, sem equipe, a do cadastro (`fn_users_caller`). Havendo mais de um administrador, a confirmação de qualquer um vale.

## O que já existe
- **Inativar não bloqueia o acesso:** a lista de usuários grava `status_id = 3` e diz "suspender o acesso", mas não foi encontrada verificação no login, no app nem nas permissões do banco.
- **Celular:** o app monta `mobile_whatsapp` retirando sempre o dígito após o DDD, sem conferir. Isso ocorre em três pontos de `usersService` (cadastro, edição e `updatePhoneNumber`).
- **Arrastar pessoas entre equipes:** Programação Diária (`@dnd-kit`, `ScheduleTeamColumn`, `ScheduleMemberTeamModal`).
- **Regime e expediente:** `WorkRegimeFields`; colunas `work_regime`, `shift_reference_date`, `shift_start`, `shift_end`.
- **Travas no banco:** todo usuário precisa de equipe; admin altera equipe, líder e situação de outros; ninguém altera a própria situação.
- **Integrantes:** são os usuários com a mesma `team_id`. O Perfil do líder permite "emprestar" alguém: a equipe de origem fica em `team_id_previous`, e remover devolve a pessoa a ela. A transferência definitiva apaga a origem (`updateUserTeam`).
- **Veículo favorito:** é o veículo do cadastro (`users.vehicle_id`), um por pessoa, escolhido no Perfil. Só administrador ou líder altera; o banco não impede que duas pessoas tenham o mesmo.
- **Envio de WhatsApp:** n8n + Evolution, instância `SIGES`.

## A tela
Entrada em Ajustes, "Revisão da equipe", visível para `is_admin`. Quando houver pendência, um aviso no início do app leva a ela.

```
Revisão da equipe     32 de 40 confirmados     vence em 6 dias
[Pendentes] [Confirmados] [Todos]              buscar pessoa…
┌ Equipe A · 3 pessoas ─┐ ┌ Equipe B · 2 pessoas ─┐ ┌ Inativos ─┐
│ João ★             ✔  │ │ Ana ★       verificar │ │ Pedro     │
│ Seg–Sex 08–18         │ │ 12x36 · falta dia     │ │           │
│ Veículo ABC1D23       │ │ Veículo: definir      │ │           │
│ Bruno        pendente │ │ Caio       emprestado │ │           │
│ [+ Integrante]        │ │ [+ Integrante]        │ │           │
│ [Confirmar equipe]    │ │ [Confirmar equipe]    │ │           │
└───────────────────────┘ └───────────────────────┘ └───────────┘
```

- **Arrastar para outra equipe:** transferência definitiva, salva na hora. Quem está em visita não pode ser movido.
- **Arrastar para Inativos:** inativa, com confirmação. Quem está em visita não pode ser inativado.
- **Arrastar de Inativos para uma equipe:** abre a ficha; reativar exige dados completos e já conta como confirmação.
- **Alternativa ao arraste:** botão "Mover" em cada pessoa, para celular e teclado.
- **Integrantes da equipe:** cada coluna mostra todos, com o líder (★) no topo. "+ Integrante" busca alguém da empresa e o transfere para a equipe; retirar alguém exige escolher a equipe de destino, pois ninguém fica sem equipe.
- **Emprestados:** aparecem com a marca "emprestado" e a equipe de origem. O admin escolhe "Tornar definitivo" ou "Devolver à origem", ou mantém o empréstimo; nenhum deles impede a confirmação.
- **Veículo favorito:** na ficha e no cartão do líder, com a mesma busca de veículos do Perfil. Se outra pessoa já tiver o mesmo favorito, a tela avisa, mas permite.
- **Ficha da pessoa:** celular, regime, dia de referência do 12x36, expediente, equipe, veículo favorito e situação. Botões "Salvar" e "Confirmar".
- **Confirmar equipe:** confirma quem está completo e lista quem ficou de fora, com o motivo.

**Completo** = equipe, regime, expediente válido, dia de referência se 12x36, e celular verificado. Para o líder, também o veículo favorito ou a opção "Não usa veículo"; para os demais, o veículo é opcional. Quem não é líder pode ser marcado como "Não possui celular", o que dispensa a verificação enquanto não houver número no cadastro. Um favorito excluído ou indisponível conta como não definido. Só o completo pode ser confirmado.

A tela exige internet; sem conexão, mostra o aviso padrão e não permite alterações.

## Verificação do celular
1. O admin informa o número e toca em "Enviar código".
2. A pessoa recebe: *"SIGES: o código de verificação de João Silva é 482913. Vale por 10 minutos. Informe-o somente no SIGES ou ao administrador da sua empresa."*
3. A pessoa digita o código no SIGES dela (aviso no início e no Perfil), ou dita ao admin, que o digita na ficha.
4. Código certo: o número é gravado como verificado, com data, quem digitou e o endereço de WhatsApp devolvido pela Evolution. O número anterior continua valendo até esse momento.

| Regra | Valor |
|---|---|
| Validade do código | 10 minutos |
| Tentativas por código | 5 |
| Intervalo entre envios | 1 minuto |
| Limite por pessoa | 5 envios por dia |
| Limite por número | 20 envios por dia, somando todas as pessoas |

- Número sem WhatsApp ou falha no envio: o admin vê o erro na hora.
- O código é guardado só como hash e nunca aparece nas notificações do app, em telas ou em registros do banco.
- Verifica-se uma vez por número. Mudar o número em qualquer tela remove a verificação.
- **Celular compartilhado é permitido** (decisão do usuário): o mesmo número pode ficar verificado para várias pessoas.
  - Cada pessoa é verificada com o próprio código; o código de uma não serve para outra. Por isso a mensagem traz o nome.
  - A ficha mostra "Também usado por…", só como informação.
  - Avisos do SIGES para essas pessoas chegam todos ao mesmo aparelho.
- Se o admin digitou o código, isso fica registrado: a prova é mais fraca do que quando a própria pessoa digita.

## Prazo e inativação
- Cada pessoa tem a própria data de confirmação; vence 30 dias depois.
- Usuário novo ou ativado: 30 dias a partir da ativação.
- Avisos por WhatsApp aos administradores da empresa faltando 7, 3 e 1 dia, com a quantidade de pendentes. Um por dia de aviso e por administrador.
- Rotina diária às 06:00 (São Paulo): inativa os vencidos. Quem está em visita fica para a primeira rotina depois de encerrá-la.
- Empresa sem administrador ativo não entra na inativação por falta de confirmação e aparece para o super administrador.
- **Inativação por falta de uso** (pedido do usuário em 27/12/2026): quem passa mais de 30 dias corridos sem usar o SIGES é inativado, mesmo que o administrador o tenha confirmado.
  - Conta o último uso do app, registrado enquanto ele está aberto e com internet (`users_tracker.last_online_at`), e não a última digitação de senha: a sessão fica aberta por semanas, e contar só o login inativaria quem usa todo dia.
  - Quem nunca entrou conta a partir da criação ou da última ativação. Reativar reinicia a contagem.
  - Uso só sem internet conta quando o aparelho reconectar.
  - **Vale também para administradores** (decisão do usuário em 27/12/2026). Só o super administrador é preservado, para sempre haver quem reative.
  - Administrador inativado é reativado por outro administrador da empresa ou pelo super administrador.
  - Se era o último administrador ativo da empresa, o super administrador é avisado por WhatsApp. A empresa deixa de sofrer inativação por falta de confirmação até ter outro, mas a por falta de uso continua.
  - Quem está em visita espera o encerramento.
  - A pessoa recebe um WhatsApp 7 e 1 dia antes; a tela de revisão mostra "sem uso há N dias" a partir de 20 dias.
  - O motivo ("falta de uso" ou "não confirmado") fica no histórico e aparece ao administrador.
- **Primeiro ciclo:** só avisa. A inativação só passa a valer a partir de uma data definida pelo usuário.
- Cada confirmação, inativação e reativação fica registrada: quem, quando e se foi a rotina. Trocas de equipe e de veículo feitas na tela também.
- Mudar equipe ou veículo fora da tela, como um empréstimo no dia a dia, não desfaz a confirmação.

## Bloqueio de acesso
- Inativar, por qualquer tela ou pela rotina, impede novo login e renovação da sessão. Reativar libera.
- Sessão já aberta: o app verifica a situação ao abrir, ao voltar ao primeiro plano e ao reconectar; se inativo, mostra "Seu acesso está suspenso. Fale com o administrador da sua empresa." e só permite sair.
- Dados não sincronizados do aparelho são preservados e enviados quando a pessoa for reativada.
- Sem internet, o aparelho só descobre a inativação ao reconectar.
- **Inativos atuais:** hoje talvez ainda entrem. Antes de ligar o bloqueio, uma consulta lista quem seria afetado, para o usuário revisar.

## Abordagens
### Quem é inativado
| Opção | Troca |
|---|---|
| **Só quem não foi confirmado (proposta, sem objeção)** | Um esquecimento não derruba a equipe inteira |
| Todos da empresa | Cobra mais, com risco alto de parar a operação |

### Quem digita o código
| Opção | Troca |
|---|---|
| **A pessoa, ou o admin se ela ditar (aprovada)** | Funciona a distância e para quem não entra no app |
| Só a pessoa | Prova mais forte, mas trava inativos |
| Responder à mensagem | Exige tratar respostas do WhatsApp |

### Onde o bloqueio acontece
| Opção | Troca |
|---|---|
| **No login do Supabase, a partir da situação do usuário, e no app (escolhida)** | Vale para qualquer cliente; a sessão aberta dura até renovar, e o app cobre esse intervalo |
| Só no app | Simples, mas contornável pela API |
| Em cada regra de acesso do banco | Imediato, mas mexe em todas as tabelas e pesa nas consultas |

### Envio do código
| Opção | Troca |
|---|---|
| **Fluxo próprio no n8n, chamado pelo app só com um identificador (escolhida)** | Reaproveita a Evolution e responde na hora se o envio falhou; o código é gerado no banco a pedido do n8n e não passa pelo app |
| `users_notifications` | Já envia, mas mostraria o código no app e o deixaria gravado |

## Partes
- **Banco (migrations manuais, com reversão e teste):** dados da confirmação e da verificação; histórico; códigos; funções para confirmar, mover, inativar, reativar, enviar e conferir código; rotina diária com simulação; bloqueio do login; configuração (prazo, dias de aviso, data de início da inativação; vazia = desligada).
- **App:** tela, ficha, aviso ao admin, aviso para digitar o código, tela de acesso suspenso e correção dos três pontos que montam o WhatsApp.
- **n8n:** fluxo de envio do código e fluxo da rotina diária, ambos criados desativados.

Todas as regras (empresa, completude, prazo, limites) são conferidas no banco; a tela só as antecipa.

## Etapas de entrega
1. Verificação do celular por código.
2. Tela de revisão com arrastar e soltar e confirmação.
3. Bloqueio de acesso do inativo.
4. Prazo, avisos e inativação automática, começando só com avisos.

Cada etapa é útil sozinha e pode ser publicada separadamente. A 4 depende das outras três.

## A cargo de quem implementar
Nomes de tabelas e funções, componentes internos e forma de agrupar os avisos, seguindo `AGENTS.md`, `design-system/siges/MASTER.md` e os seletores e botões padrão.

## A conferir antes de implementar
- Se um usuário inativo realmente consegue entrar hoje.
- Se a versão instalada do serviço de login respeita `auth.users.banned_until` no login e na renovação.
- Como a Evolution informa que o número não tem WhatsApp e qual endereço devolve.
- Desde quando `last_online_at` é gravado, em todas as versões do app em uso, e quantos usuários seriam inativados hoje por falta de uso.
- Quantos usuários ativos, por empresa, estão sem celular ou regime, e quais empresas não têm administrador ativo.

## Testes
- **Banco:** sem uso há 30 dias não inativa e há mais de 30 inativa; reativado não é inativado de novo no dia seguinte; quem nunca entrou conta da ativação; líder sem veículo e sem "Não usa veículo" não confirma; empréstimo tornado definitivo e devolvido; admin de outra empresa barrado; incompleto não confirma; vencimento no dia exato; em visita não é inativado; administrador preservado sem confirmação, mas inativado sem uso; super preservado nos dois casos; último administrador inativado avisa o super; empresa sem admin preservada; código vencido, errado cinco vezes e reutilizado; número compartilhado por duas pessoas, com o código de uma recusado para a outra; dupla execução da rotina.
- **App:** integrante incluído e retirado; aviso de veículo repetido; arrastar e "Mover" dão o mesmo resultado; falha ao salvar devolve a pessoa à equipe; "Confirmar equipe" com incompletos; tela de acesso suspenso preserva os dados pendentes.
