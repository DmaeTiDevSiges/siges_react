# Botão Disponibilidade na Programação Diária — desenho

Data: 29/11/2026

## Objetivo

Consultar e ajustar o calendário **Disponibilidade das Equipes** sem sair da Programação,
já posicionado no dia que está sendo programado. Substitui, no desenho
`2026-11-29-disponibilidade-programacao-design.md`, o item "edição do calendário" de
"Fora desta etapa".

## Regras

- O botão **DISPONIBILIDADE** aparece para quem acessa a Programação.
- Quem o vê também edita: marcar TN/TE em qualquer dia, copiar de outra competência e confirmar.
- O modal abre no mês e na semana da **data selecionada** (não necessariamente hoje), com a
  coluna desse dia destacada (cabeçalho e células). Navegar pelas semanas mantém o destaque
  apenas nesse dia.
- Equipes: as avaliáveis do departamento **prestador do contrato** (as do quadro).
- Mês fechado: abre só para consulta.
- Fechar mês continua apenas na Ociosidade.
- Ao confirmar, os TN/TE dos cards são recarregados.
- Sem contrato ou prestador, o botão fica desabilitado. Sem rede, abrir mostra erro e a
  programação segue como está.
- A tela Ociosidade não muda.

## Caminhos considerados

| Caminho | A favor | Contra |
|---|---|---|
| **A. Ampliar as funções atuais do calendário** (escolhido) | Uma regra de gravação só; sem código SQL duplicado | A permissão da Programação passa a valer nas funções também fora desta tela |
| B. Funções novas só para a Programação | Funções atuais intactas | Duplica a gravação do mês e o recálculo dos totais |

## Banco

Migration nova com `_DOWN`, aplicação manual: `get_team_shifts_calendar` e
`save_team_shifts_calendar` passam a aceitar também `can_view` de `orders_daily_schedule`.
O restante das duas funções não muda (mês fechado e equipe não avaliável continuam recusados).
Sem a migration, quem não tem permissão do calendário recebe a mensagem de erro ao abrir.

## Ponto de atenção

Confirmar substitui o calendário do **mês inteiro** do departamento. Se outra pessoa alterar um
turno enquanto o modal está aberto, a confirmação sobrescreve essa mudança. Já é assim na
Ociosidade; com mais gente editando, fica mais provável. Não será tratado nesta etapa.

## Testes

- Modal: abre na semana do dia e destaca a coluna (teste de tela).
- Programação: botão abre o modal com os dados do prestador e recarrega os cards ao confirmar.
- SQL: conferência manual após aplicar.

## A cargo da implementação

Posição do botão (junto às ações do topo), cor do destaque, reaproveitamento do modal e das
cargas existentes, horas por turno (mesmas salvas no navegador pela Ociosidade).

## Ajuste: turno no aviso de equipe indisponível (29/11/2026)

- O aviso troca "Cancelar" e "Programar mesmo assim" pelos botões `TN` e `TE`.
- Clicar em um deles lança o turno da equipe no dia e programa a OS. O X fecha sem alterar nada.
- Se o lançamento falhar (ex.: mês fechado), aparece o erro e a OS é programada mesmo assim.
- O alerta dentro da janela de autorização não muda.
