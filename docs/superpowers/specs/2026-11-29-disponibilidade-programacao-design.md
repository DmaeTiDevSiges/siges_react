# Disponibilidade das equipes na Programação Diária — desenho

Data: 29/11/2026

## Objetivo

Ajudar quem monta a Programação Diária a escolher a equipe, mostrando a disponibilidade já
lançada no calendário da tela Ociosidade. A tela **informa e avisa; não bloqueia**, porque o
calendário pode estar desatualizado.

## Caminhos considerados

| Caminho | A favor | Contra |
|---|---|---|
| **A. Consulta própria da Programação** (escolhido) | Quem acessa a página vê, sem ganhar acesso ao calendário; não mexe no quadro | Exige migration |
| B. Reaproveitar `get_team_shifts_calendar` | Sem migration | Exige permissão do calendário de cada gestor |
| C. Incluir em `fn_orders_daily_schedule_board` | Uma requisição a menos | Altera a função principal da Programação |

Também decidido: informar e avisar (e não bloquear nem calcular capacidade em horas).

## Regras

Situação de cada equipe na data selecionada:

| Situação | Quando | Selo |
|---|---|---|
| TN | só turno normal marcado | `TN` |
| TE | só turno extra marcado | `TE` |
| TN e TE | os dois marcados | `TN` `TE` |
| Indisponível | equipe avaliável, mês preenchido, dia sem marcação | `Indisponível` |
| Sem informação | mês não preenchido, ou equipe não avaliável | nenhum |

- O lançamento é do **mês inteiro**: o mês está preenchido quando o departamento tem ao menos
  uma marcação nele.
- A marcação é da **equipe**: líderes da mesma equipe compartilham o selo, e emprestar um
  membro não muda a disponibilidade.
- Departamento: o **prestador do contrato** (o mesmo das colunas do quadro).
- Dias passados mostram a disponibilidade, sem avisos (a programação de OS segue somente
  leitura); TN e TE podem ser alterados (ver o ajuste abaixo).

## Na tela

- **Card da equipe:** selo no cabeçalho; o card indisponível fica esmaecido, mas continua
  aceitando OS.
- **Ordem:** a ordem atual das equipes com OS no dia não muda. Entre as demais: disponíveis,
  depois indisponíveis, por último sem informação; empate mantém a ordem atual.
- **Aviso:** pede confirmação quando uma OS **entra** numa equipe indisponível (arraste ou menu,
  vinda da prioridade ou de outra equipe). Reordenar dentro da coluna não avisa. Cancelar não
  altera nada.
  - Quando a entrada já abre a confirmação de autorização (OS Em Avaliação), o aviso aparece
    dentro dela, sem uma segunda janela.
- **Menu "Mover para a equipe":** equipes indisponíveis aparecem identificadas.

## Ajuste: turnos clicáveis no card (29/11/2026)

Substitui os selos e o item "edição do calendário" de "Fora desta etapa".

- Equipe avaliável mostra sempre `TN` e `TE`; inativo fica cinza (o texto "Indisponível" sai do card).
- Clicar liga, clicar de novo desliga, gravando no calendário de turnos e nos totais do mês.
- Quem pode: quem acessa a Programação, em qualquer data; mês fechado bloqueado.
- Migration `20261214_orders_daily_schedule_set_shift.sql`.
- Desfazer não apaga turnos já alterados.

## Banco

Migration nova (aplicação manual), com `_DOWN`:
`fn_orders_daily_schedule_availability(p_department_id, p_date)`, `SECURITY DEFINER`.

- Permissão: `can_view` de `orders_daily_schedule`.
- Retorna, para as equipes avaliáveis do departamento, os turnos do dia, e indica se o mês está
  preenchido.
- Somente leitura. Não altera o calendário, o quadro nem as permissões existentes.

## Falhas

Sem a migration, sem permissão ou com erro na consulta, o quadro funciona como hoje, sem selos,
sem avisos e sem reordenar. A disponibilidade nunca impede carregar ou salvar a programação.

Ela é recarregada ao trocar contrato ou data e no botão atualizar.

## Fora desta etapa

PDF, mensagem do WhatsApp, cálculo de horas ou capacidade, modo offline e edição do calendário
pela Programação.

## Testes

- Regra da situação (as cinco linhas da tabela) e ordenação: testes de unidade.
- Card (selo e esmaecido), aviso e menu: testes de tela.
- SQL: conferência manual após aplicar.

## Fica a cargo da implementação

Nomes de arquivos e componentes, cores dos selos (TN azul; TE vermelho no card) e
texto exato do aviso.
