# Programação Diária de Atendimento — plano

Tela **Gestão > aba Programação** (`orders-daily-schedule`): o gestor monta, por **contrato e dia**,
a prioridade de atendimento das OSs e a distribuição delas pelas equipes. O líder vê a sequência
da própria equipe no **Meu Painel**.

**Situação (10/11/2026):** código pronto (ainda não commitado), `tsc` em conferência.
Falta o usuário **aplicar as migrations** e **conceder `can_create`**, e depois validar na tela
pelo [roteiro de testes](#roteiro-de-testes-na-tela).

---

## 1. Pendências

| # | Item | Responsável | Situação |
|---|------|-------------|----------|
| 1 | Aplicar (ou reaplicar) `20261110_create_orders_daily_schedules.sql` — permissão passou de `edit` para `create`, rota renomeada e corrigido o erro `position` no `RETURNS TABLE` | Usuário (SQL Editor) | Pendente |
| 2 | Aplicar `20261126_create_orders_daily_schedules_logs.sql` (log das movimentações) | Usuário (SQL Editor) | Pendente |
| 3 | Conceder **`can_create`** da rota `orders_daily_schedule` aos perfis que montam a programação (só `can_edit` não basta mais) | Usuário (Permissões) | Pendente |
| 4 | Conferir `npx tsc --noEmit` sem erros | Dev | Em andamento |
| 5 | Rodar o [roteiro de testes](#roteiro-de-testes-na-tela) | Usuário + dev | Pendente |
| 6 | Commit das mudanças | Dev, quando o usuário pedir | Pendente |
| 7 | Aplicar `20261128_orders_daily_schedule_board_performance.sql` (desempenho: visão enxuta + RPC única + índice). Antes, rodar a conferência de colunas do cabeçalho do arquivo | Usuário (SQL Editor) | Pendente |
| 8 | (Opcional) `20261127_clear_orders_daily_schedules_priorities.sql`: limpa a prioridade de todos os dias (com cópia de segurança) | Usuário (SQL Editor) | Pendente |

As duas migrations são idempotentes (testadas em Postgres local; a 20261126 aplicada duas vezes
sem erro) e rodam dentro de `BEGIN/COMMIT`. A 20261126 tem `_DOWN` para reverter.

---

## 2. Regras de negócio (decididas em 10/11/2026)

### 2.1 Estrutura do quadro (de cima para baixo)

1. **OS's ABERTAS** (faixa azul): OSs abertas do contrato **ainda não priorizadas**, por data de abertura.
2. **OS's PRIORIDADE DE ATENDIMENTO** (faixa âmbar): as OSs escolhidas, em ordem
   (à esquerda = mais prioritária).
3. **Equipes**: uma coluna por equipe do departamento prestador que tem líder ativo.

Cada faixa tem os próprios filtros (Unidade, Setor e busca).

### 2.2 O que aparece

- **OSs Em Avaliação (status 2) não aparecem** em nenhuma faixa nem coluna.
- As **colunas das equipes começam vazias** a cada dia: só mostram as OSs inseridas nelas naquele dia.
  **Exceção:** OS **em execução** aparece sempre na coluna da própria equipe (no topo, se não
  estava na sequência salva) e **não aparece** em ABERTAS nem em PRIORIDADE.
- Ao carregar, a tela descarta da coluna a OS salva que mudou de equipe ou saiu de 3/4/5/6.
  Sem isso, a RPC recusaria salvar a sequência inteira.

### 2.3 Movimentações permitidas

| De → Para | Regra |
|-----------|-------|
| ABERTAS → PRIORIDADE | Permitido; entra na posição onde foi solta, ou no fim se solta fora de um cartão |
| PRIORIDADE → ABERTAS | Permitido (volta pela data de abertura) |
| PRIORIDADE → PRIORIDADE | Reordena |
| ABERTAS → equipe | **Proibido** (precisa passar por PRIORIDADE antes) |
| PRIORIDADE → equipe, OS **Em Avaliação** | Qualquer equipe; ao entrar, a OS é **autorizada** para ela. Hoje não ocorre, porque Em Avaliação não aparece |
| PRIORIDADE → equipe, OS **Autorizada** | **Qualquer equipe.** Na própria, só entra na coluna; em outra, **atualiza na OS a equipe responsável e o líder** (`team_id`/`team_leader_id`, só se ainda estiver Autorizada) |
| PRIORIDADE → equipe, OS **Agendada/Suspensa** com equipe definida | **Só a própria equipe**; a OS não muda |
| Equipe → equipe, OS **Autorizada** | Permitido; atualiza equipe responsável e líder na OS e sai da coluna antiga |
| Equipe → equipe, demais | **Proibido** (só reordena na própria coluna) |
| Equipe → PRIORIDADE ou ABERTAS, OS **Autorizada** | Permitido: sai da coluna do dia (log `unassign_team`); a OS **continua Autorizada com a mesma equipe e líder**. Em PRIORIDADE entra na posição solta; em ABERTAS também sai da prioridade |
| Equipe → PRIORIDADE, OS **Suspensa** | Permitido: sai da coluna do dia (log `unassign_team`), continua Suspensa com a mesma equipe e líder; de PRIORIDADE pode seguir para ABERTAS. **Direto para ABERTAS, não** |
| Equipe → faixas, demais | Proibido |
| Cada OS | Entra em **uma equipe só** por dia |

### 2.3.0 Membros das equipes

- O card do líder mostra o cargo dele e os demais membros (avatar, apelido e código do cargo).
- Arrastar um membro para outra equipe é um **empréstimo**: muda `users.team_id` e guarda a
  equipe de origem; arrastar de volta para a origem desfaz.
- Clicar no membro (ou Enter) abre a lista de equipes de destino; mesma regra do arraste.
- A mensagem do WhatsApp lista, por equipe, o líder e os membros com o código do cargo.
- Pode quem **acessa a página** (`can_view`). Dias passados não permitem mover.
- Não movem: líderes, inativos e quem está com visita em andamento.
- Requer a migration `20261212_orders_daily_schedule_move_member.sql` (aplicação manual).

### 2.3.05 Disponibilidade

Vem do calendário de turnos (Ociosidade), pelo departamento prestador. **Informa e avisa; não bloqueia.**

Cada card de equipe avaliável mostra os botões **TN** e **TE** (TN azul, TE vermelho, cinza = inativo): clicar liga, clicar
de novo desliga, gravando no calendário. Pode quem acessa a página, em qualquer data; só o mês
fechado não muda. Requer também a migration `20261214_orders_daily_schedule_set_shift.sql`. A coluna "Selo"
abaixo descreve a situação; o indisponível aparece com TN e TE cinza e o card esmaecido.

| Situação | Quando | Selo |
|---|---|---|
| TN / TE / ambos | turnos marcados no dia | `TN` `TE` |
| Indisponível | equipe avaliável, mês preenchido, dia sem marcação | `Indisponível` |
| Sem informação | mês sem nenhuma marcação, ou equipe não avaliável | nenhum |

- Entre as equipes sem OS: disponíveis, indisponíveis, sem informação.
- OS entrando em equipe indisponível pede confirmação (na autorização, o alerta vai dentro dela).
  Dia passado mostra o selo, sem aviso.
- Erro na consulta: o quadro funciona sem selos.
- Requer a migration `20261213_orders_daily_schedule_availability.sql` (aplicação manual).

### 2.3.1 Arrastar × rolar

- A OS só é arrastada pela **alça ⠿** no canto do cartão.
- Clicar e puxar em qualquer outro lugar **rola** a faixa ou as equipes para os lados.
- Nas faixas, a roda do mouse também rola para os lados e a barra de rolagem fica visível.
- No celular, deslizar o dedo rola normalmente; para arrastar, use a alça ou o menu ⋮.

### 2.4 OS em execução (status 5)

- Aparece **só na coluna da própria equipe**, automaticamente (fora de ABERTAS e PRIORIDADE).
- **Não se move**: não é arrastável, não tem menu ⋮ e mostra cadeado.
- Tem **borda verde pulsando** (sem animação para quem configurou o sistema para reduzir movimento).
- Se outras OSs forem reordenadas em volta, o número dela pode mudar.

### 2.5 Permissões

- Tudo o que move ou grava exige **`canCreate('orders_daily_schedule')`**: priorizar, despriorizar,
  reordenar, inserir na equipe.
- Sem essa permissão, a tela é só leitura (aviso "acesso só de visualização").
- As RPCs conferem `fc_has_route_permission('orders_daily_schedule', 'create')`.
- Rota: `route_key = orders_daily_schedule`, `route_path = /orders_daily_schedule`.

### 2.6 Dias passados

- Só leitura na tela e nas RPCs (recusam `p_date < hoje` em São Paulo).
- A faixa ABERTAS não aparece em dia passado.

### 2.7 Histórico (consulta)

Ao escolher um dia passado, a tela mostra **a prioridade e a distribuição por equipe registradas
naquele dia**. Equipes que hoje não têm líder ou foram desativadas também aparecem, com
"Sem líder atual" no cabeçalho.

| O quê | Tabela | Conteúdo |
|-------|--------|----------|
| Prioridade do dia (estado final) | `orders_daily_schedules_priorities` | OS + posição |
| Distribuição por equipe (estado final) | `orders_daily_schedules_items` | OS + equipe + posição |
| Cabeçalho do dia | `orders_daily_schedules` | contrato, dia, quem gravou por último e quando |
| Cada movimentação | `orders_daily_schedules_logs` | OS, ação, equipe de origem e destino, posição, usuário, horário |

Ações do log: `prioritize`, `unprioritize`, `authorize_team`, `assign_team`, `change_team` e `unassign_team`.
`change_team` = OS Autorizada mudou de equipe (guarda a equipe de origem e a de destino). Reordenar dentro da mesma faixa ou
coluna **não** gera log.

**Herança da prioridade:**
- Dia **sem registro nenhum** começa com a última prioridade registrada antes dele.
- **Hoje:** ao abrir a tela, quem tem `canCreate` já grava a herdada como a do dia.
- **Dia futuro:** grava no primeiro movimento.
- Dia com registro e prioridade vazia (esvaziada de propósito) **não** herda.

### 2.8 Meu Painel (líder)

`fn_orders_daily_schedule_my_day` devolve a sequência do dia da equipe do usuário logado
(`SECURITY DEFINER`; o líder não precisa de permissão na rota).

### 2.9 Mensagem para o grupo de WhatsApp (16/11/2026)

Botão verde só com o ícone (`FaWhatsapp` de `react-icons/fa`, quadrado 32×32), logo à direita do botão de PDF. Abre o modal "Mensagem para o
WhatsApp" com o texto da programação do dia, **editável**, e o botão **Copiar mensagem** (o usuário
cola na conversa do WhatsApp). **Decisão (16/11/2026): não haverá envio direto nem agendado ao
grupo**, só copiar e colar; por isso não há grupo configurado, n8n nem migration.

- Usa os mesmos dados do PDF (`reportTeams`, `reportEmptyTeams`, `reportPriorities`): respeita o filtro EQ.RESPONSAVEL e o filtro da faixa de prioridade.
- Formato (sintaxe do WhatsApp, `*negrito*` e `_itálico_`):
  1. Cabeçalho com dia e contrato.
  2. Uma seção por equipe com OS (código, nome e líder), na ordem de execução: `n. OS 1234 · Unidade / Setor / Posição` e o serviço solicitado em itálico, cortado em 90 caracteres.
  3. Linha "Sem OS programadas" com as equipes vazias.
  4. "Prioridade de atendimento (sem equipe)": só as prioritárias ainda sem equipe; as já programadas aparecem na coluna da equipe.
  5. Total de OS programadas e de equipes.
- A faixa ABERTAS não entra na mensagem.
- O botão fica ativo em qualquer dia (inclusive passado, como o PDF), desabilitado só enquanto o quadro carrega.
- Cópia: `navigator.clipboard`, com `execCommand('copy')` como alternativa (WebView/HTTP).
- Teste: `services/orders/dailyScheduleMessage.test.ts` (**ainda não executado**: o Jest do ambiente de desenvolvimento falhou com `testRunner ... jest-circus/runner not found`; a saída foi conferida com `tsx`. Rodar `npm test` na máquina do usuário).

---

## 3. Banco

| Migration | Conteúdo |
|-----------|----------|
| `20261110_create_orders_daily_schedules.sql` | Rota, tabelas `orders_daily_schedules`, `_items` e `_priorities`; RPCs `fn_orders_daily_schedule_save`, `fn_orders_daily_priorities_save` e `fn_orders_daily_schedule_my_day`; RLS de leitura por `view` |
| `20261126_create_orders_daily_schedules_logs.sql` (+ `_DOWN`) | Tabela `orders_daily_schedules_logs` e RPC `fn_orders_daily_schedule_log`, que exige `create` e recusa dia passado |

Gravação **só pelas RPCs** (`SECURITY DEFINER`). O client tem apenas `SELECT`, liberado pela RLS
para quem tem `view` na rota.
A gravação da sequência substitui os itens do dia de uma vez, e a da prioridade também.
Por isso o log é uma tabela própria, e não o `audits_logs`, que registraria apaga-e-recria
em vez de "OS X foi de A para B".

---

## 3.1 Desempenho da carga do quadro (10/11/2026)

| Passo | O quê | Onde |
|-------|-------|------|
| 1 | Equipes e dados do dia buscados **ao mesmo tempo** | `getBoard` |
| 2 | Herança da prioridade numa **consulta só** (antes: laço de até 30) | RPC; sem ela, `loadBoardDataDirect` com `!inner` |
| 3 | Equipes e líderes **guardados por 5 min**; o botão ⟳ busca de novo (`fresh`) | `getTeamsWithLeaders` |
| 4 | **Visão enxuta** `v_orders_daily_schedule` (só as junções obrigatórias da `v_orders` e as do cartão) | migration 20261128 |
| 5 | **RPC única** `fn_orders_daily_schedule_board(contrato, dia, só_leitura)`: cabeçalho, sequência, prioridade/herança e OSs num JSON (`SECURITY INVOKER`) | migration 20261128 |
| 6 | **Índice parcial** `idx_orders_contract_open_requested` (OSs abertas por contrato) | migration 20261128 |

Sem a 20261128, o app usa as consultas diretas, já com os passos 1 a 3. Com ela, passa a usar
a RPC sozinho; se a RPC sumir (DOWN), volta para as consultas diretas.

## 4. Arquivos

| Arquivo | Papel |
|---------|-------|
| `views/Dashboards/OrdersDailyScheduleScreen.tsx` | Tela: faixas, colunas, arrastar e soltar, regras de movimento, gravação com atraso (~1 s), herança |
| `services/orders/dailyScheduleService.ts` | Monta o quadro (`getBoard`), grava sequência e prioridade, `logMove`, autorização |
| `services/dataService.ts` | Fachada: `getDailyScheduleBoard`, `saveDailySchedule`, `saveDailyPriorities`, `logDailyScheduleMove`… |
| `components/orderRequests/dailySchedule/ScheduleOrderCard.tsx` | Cartão; `isScheduleLocked` (em execução) e `scheduleTeamRule` (para qual equipe pode ir) |
| `components/orderRequests/dailySchedule/ScheduleOrderActionsModal.tsx` | Menu ⋮ (alternativa ao arraste no celular): priorizar, devolver, subir/descer, inserir na equipe |
| `components/orderRequests/dailySchedule/ScheduleTeamColumn.tsx` | Coluna da equipe |
| `services/orders/dailyScheduleMessage.ts` | `buildDailyScheduleMessage`: texto do WhatsApp (função pura) — ver 2.9 |
| `components/orderRequests/dailySchedule/ScheduleWhatsAppModal.tsx` | Modal com o texto editável e botão Copiar |
| `components/dashboards/DashboardTabs.tsx` | Aba "Programação", à esquerda de "Visitas" |
| `components/ui/FilterSelect.tsx` | `autoWidth`: filtro Contrato cresce com o nome |
| `index.css` | Animação `animate-execution-pulse` |

---

## 5. Em aberto / ideias (não implementadas)

- **Retirar OS Agendada da equipe:** Autorizada e Suspensa voltam da coluna para as faixas;
  Agendada inserida por engano não sai pela tela.
- **Tela de histórico do log:** o log só pode ser consultado no banco. Sugestão: botão
  "Histórico" na Programação com a linha do tempo do dia.
- **Em Avaliação fora da programação:** com isso, a regra "Em Avaliação vai para qualquer equipe
  e é autorizada" não é usada. Autorizar passa a ser feito fora da Programação. Revisitar se
  o fluxo de autorização precisar voltar para cá.
- **Trava só no app:** o banco aceita gravar a sequência com OS em execução e não valida a regra
  "só a própria equipe". Considerar validar também nas RPCs.
- **Dia sem acesso:** o registro nasce quando alguém abre ou mexe na tela naquele dia. Dia sem
  acesso fica sem histórico.

---

## Roteiro de testes na tela

Usuário com `can_create`, contrato com OSs abertas em várias situações, dia de hoje.

- [ ] Aba "Programação" aparece à esquerda de "Visitas"; filtro Contrato com o nome inteiro
- [ ] ABERTAS mostra as OSs abertas **sem** as Em Avaliação; colunas das equipes vazias
- [ ] Arrastar de ABERTAS para PRIORIDADE: contorno tracejado ao pegar, destaque azul ao passar por cima, entra na posição
- [ ] Soltar sobre o título ou os filtros de PRIORIDADE: entra no fim
- [ ] PRIORIDADE → ABERTAS volta pela data de abertura; menu ⋮ faz o mesmo nos dois sentidos
- [ ] ABERTAS → equipe: recusa com aviso
- [ ] PRIORIDADE → equipe com OS Autorizada de outra equipe: OS passa a ter a nova equipe e o novo líder (conferir no detalhe da OS)
- [ ] Autorizada de uma coluna para outra: sai da antiga, atualiza equipe e líder; log `change_team`
- [ ] Autorizada da coluna para PRIORIDADE (entra na posição) e para ABERTAS (sai também da prioridade); equipe e líder da OS não mudam; log `unassign_team`
- [ ] Agendada/Suspensa: só entra na própria equipe; outra equipe recusa com aviso
- [ ] Suspensa da coluna para PRIORIDADE: sai da equipe no dia (log `unassign_team`); direto para ABERTAS recusa com aviso; de PRIORIDADE vai para ABERTAS
- [ ] Inserir a mesma OS de novo: aviso "já programada para a equipe X"
- [ ] Equipe → outra equipe com OS não Autorizada: recusa; reordenar na coluna funciona
- [ ] Rolar ABERTAS, PRIORIDADE e as equipes clicando e puxando no cartão (sem mover a OS); roda do mouse rola as faixas
- [ ] Arrastar a OS só pela alça ⠿; no celular, deslizar rola e a alça arrasta
- [ ] OS em execução: só na coluna da própria equipe (fora de ABERTAS e PRIORIDADE), borda verde pulsando, cadeado, não arrasta, sem menu ⋮
- [ ] Cartão expande ao passar o mouse e mostra a descrição inteira; setor e posição no mesmo negrito
- [ ] Recarregar a página: prioridade e colunas continuam iguais (gravadas)
- [ ] `orders_daily_schedules_logs` tem uma linha por movimentação, com o usuário certo
- [ ] Dia anterior: só leitura, mostra o que foi registrado; nada arrasta
- [ ] Usuário só com `can_view`: aviso de visualização, nada arrasta
- [ ] Meu Painel do líder: aparece a sequência do dia da equipe dele
