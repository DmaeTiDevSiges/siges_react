# Equipe com OS programada não fica indisponível — desenho

Data: 29/11/2026

## Regra

Equipe avaliável com OS programada num dia precisa ter ao menos um turno (TN ou TE) nesse dia.
Substitui, para a programação, o princípio "avisa, mas não bloqueia".

## Comportamento

| Situação | Resultado |
|---|---|
| Card: desligar o último turno de equipe com OS no dia | Recusado, com aviso |
| Card: desligar um turno mantendo o outro | Permitido |
| Calendário (Disponibilidade ou Ociosidade): confirmar sem nenhum turno em dia com OS | Confirmação recusada por inteiro, informando equipe e data; o rascunho continua aberto |
| Programar OS em equipe indisponível (aviso) | TN/TE lança o turno e **só depois** programa; se o lançamento falhar, não programa |
| Autorizar OS para equipe indisponível | A janela de autorização exige TN ou TE no lugar do botão de confirmar, com a mesma ordem |
| Mês fechado e equipe sem turno no dia | Não é possível programar OS nela |

- OS programada em qualquer contrato conta.
- A trava do calendário vale para **todas as datas**, inclusive passadas (decidido em 29/11/2026);
  corrigir um dia passado com OS exige ajuste por SQL.
- "Indisponível" mantém o sentido atual: mês com lançamento no departamento e dia sem turno.
  Em mês sem nenhum lançamento a programação continua livre.
- Equipes não avaliáveis ficam fora da regra.
- Casos já existentes (OS em equipe sem turno) não são corrigidos nem travam o salvamento do
  dia: a trava vale para turno removido e para OS que entra na equipe.
- Tirar a OS da equipe libera desligar o turno, depois que a programação for salva.

## Caminhos considerados

| Caminho | A favor | Contra |
|---|---|---|
| Só na tela | Sem migration | Falha com usuários simultâneos e não cobre a Ociosidade |
| **Tela + banco** (escolhido) | Vale para qualquer caminho de gravação | Exige migration |

## Banco

Migration nova com `_DOWN`, aplicação manual:

- Gatilho adiado (conferido no fim da transação) em `teams_shifts_calendar`: recusa remover o
  último turno de equipe avaliável com OS programada na data. Por ser adiado, a regravação do
  mês inteiro não dispara falso erro.
- `fn_orders_daily_schedule_save`: recusa OS que **entra** em equipe indisponível; o que já
  estava naquela equipe é aceito.
- As duas travas se serializam por equipe, para gravações simultâneas não passarem juntas.

## Na tela

- O card recusa na hora, sem esperar o banco, e mostra a mensagem do banco quando ele recusar.
- Enquanto a programação está sendo salva, vale a resposta do banco.

## Testes

- Tela: bloqueio no card, ordem "turno depois programação" nos dois avisos e falha sem programar.
- SQL: roteiro de conferência manual (arquivo `_TESTE.sql`).

## A cargo da implementação

Textos das mensagens, nomes de funções e gatilhos.
