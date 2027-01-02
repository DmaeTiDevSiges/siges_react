# Central de Gestão — plano da primeira versão

> Criado em 31/12/2026. Status: **etapas 1 a 4 programadas; falta aplicar a migration e validar na tela**. A etapa 5 não foi feita.
>
> **Para colocar em uso (manual):**
> 1. Aplicar `dev/supabase/migrations/20261305_central_gestao.sql` e depois `20261306_central_gestao_mes.sql` no SQL Editor.
> 2. Rodar o `_TESTE` de cada uma, que não grava nada. O da 20261306 mostra o tempo das funções.
> 3. Reiniciar o container `rest`, para a API enxergar as funções novas.
> 4. Fazer a validação da seção 6.
>
> As migrations só foram testadas num Postgres local com tabelas simuladas, não no banco real.
> Protótipo (link privado do autor): <https://claude.ai/artifact/M4HFHdnbTomZLn2kHw1nmt>

Nova tela em **Gestão > Central** para o **gestor da operação** responder: "o que precisa da minha atenção agora?".
Ela não substitui os painéis atuais: mostra o essencial e leva ao registro ou ao painel certo.

## 1. Escopo

| Entra na primeira versão | Fica para depois |
|---|---|
| **Precisa de você:** cinco alertas, com os itens de cada um | |
| **Hoje:** programação do dia, equipes em visita, visita mais longa | |
| **Mês, semanas e todos os painéis** (incluídos depois, a pedido: ver 2.6) | |
| Filtro dos alertas por área | Filtros por cliente, contrato e mês |
| Abrir a OS, a visita ou o painel | Abrir o painel já filtrado |
| | Resumo diário no WhatsApp |

A tela só lê dados. Não aprova, não autoriza e não altera nada.

## 2. Regras de negócio

### 2.1 OS atrasada

**Decidido em 31/12/2026: o atraso conta a partir da data em que a OS foi autorizada.**

- **Entram:** OS Autorizada (3), Agendada (4) e Em Execução (5).
- **Não entram:** SS/Não Programada (1), Em Avaliação (2), Suspensa (6), Cancelada (7) e Concluída (8).
- **Data de autorização:** o registro mais recente de situação 3 em `orders_statuses_logs` (`order_status_at`; na falta, `created_date`). É a mesma origem usada pelo Cronograma (`getAuthorizedOrdersFromStatusLogs`).
- **Não usar `orders.status_at` para todas:** esse campo muda quando a OS é agendada ou entra em execução. Ele só serve de reserva quando a OS ainda está na situação 3 e não tem registro no log.
- **Sem data:** a OS não conta como atrasada, mas a tela informa "N OS sem data de autorização". O histórico foi refeito em 26/09/2026 (`20260926_backfill_orders_statuses_logs.sql`), e OS antigas podem não ter esse registro.
- **Dias:** corridos, no calendário de São Paulo.
- **Limite proposto: mais de 30 dias**, igual ao corte "atrasada" de `utils/orderAttention.ts`. Valor adotado (seção 7); muda em `OVERDUE_DAYS`, em `utils/managementCentral.ts`.
- **Ordem:** mais dias primeiro; no empate, prioridade alta primeiro.

> **Diferença visível:** hoje as listas de OS colorem a idade pela data de **solicitação**. Uma OS pode estar "atrasada" na lista e ainda não na Central. Por isso a Central sempre escreve "autorizada há N dias". As listas não mudam nesta versão.

### 2.2 Demais alertas

| Alerta | Critério | "Desde quando" |
|---|---|---|
| Ativos em manutenção | Ativos distintos em `orders_visits_assets` com movimentação aprovada (`is_moved` e `processing_id = 5`), `after_status_id = 3` e `after_status_at` até hoje, que continuam em Manutenção no cadastro (`assets.status_id = 3`). Regra de 01/01/2027; antes contava posições indisponíveis | `after_status_at` mais recente do ativo |
| Visitas aguardando aprovação | Etapa 3 (aprovação técnica) **ou** etapa 5 com custos `waiting` (aprovação financeira), não arquivadas | `getStageEnteredAt` (`utils/visitsStageAging.ts`) |
| Materiais (desde 02/01/2027: quatro cartões ao abrir) | Soma de `min_stock > 0` e `quantity <= min_stock` com as compras pendentes e autorizadas. Entradas dos últimos 60 dias (compras concluídas e notas finalizadas) têm cartão, mas não entram na soma | Estoque: saldo e mínimo. Compras: dias desde o pedido ou a autorização |
| Orçamentos em análise | Situação `waiting` | `daysWaiting` (`utils/orderBudgetsDashboard.ts`) |

Alertas zerados somem, menos Orçamentos em análise, que fica com zero enquanto houver outro alerta. Sem nenhum alerta, aparece "Operação em dia", mas **somente se todas as consultas tiverem dado certo**.

### 2.3 Há quanto tempo o ativo está parado

> Fora de uso na Central desde 01/01/2027: o alerta passou a contar o status Manutenção (ver 2.2). `fn_central_assets_unavailable` continua no banco, sem uso pelo app.

`last_created_at` e `last_reported_at` são da **última leitura**, não do começo da parada. Com integrações que gravam toda leitura (`record_every_reading`), um ativo parado há 12 dias pareceria parado "hoje".

O início correto é a primeira leitura indisponível depois da última leitura disponível, em `assets_available`.

### 2.4 Hoje

- **Programação:** OS dos itens de `orders_daily_schedules` com a data de hoje. Concluída = situação 8; em execução = 5; suspensa = 6, mostrada à parte; as demais = "não iniciadas". Sem programação salva: "Nenhuma programação para hoje".
- **Equipes em visita:** equipes distintas das visitas em andamento (`ov_status_id = 1`), a mesma lista da visita mais longa. Não é "em turno": o protótipo usava esse termo, mas a fonte mede visita aberta.
- **Visita mais longa:** visita em andamento com o início mais antigo.

### 2.5 Acesso

- **Só o admin super vê a Central** (decidido em 31/12/2026), mesmo que outro perfil tenha a permissão da rota. Para liberar aos gestores: tirar a exigência de `isAdminSuper` em `managementNav.ts`, `DashboardTabs.tsx` e `ManagementCentralScreen.tsx`.
- Rota nova em `cfg_routes`: `dashboard_central`, que passa a valer quando a tela for liberada aos demais perfis.
- Cada alerta também exige a permissão do painel de origem. Sem permissão, a consulta nem é feita.

| Bloco | Permissão |
|---|---|
| OS atrasadas | `dashboard_orders` |
| Visitas; equipes em visita; visita mais longa | `dashboard_orders_visits` |
| Ativos em manutenção | `dashboard_units_assets_tags` |
| Materiais | `dashboard_materials` |
| Orçamentos | `dashboard_orders_budgets` |
| Programação de hoje | `orders_daily_schedule` |

- As funções novas são `SECURITY INVOKER`, para valer o escopo de cliente e de empresa de quem consulta.

- Visitas e orçamentos também seguem os contratos do usuário (`contracts_managers`, papéis gestor e visualizador), como nos painéis de origem. O super admin vê todos.

### 2.6 Mês, semanas e painéis

O mês vai do dia 1 até hoje e é comparado aos **mesmos dias** do mês anterior.

| Número | Regra |
|---|---|
| Disponibilidade dos ativos | Conta do Histórico (20261286) em todos os setores: peso dos disponíveis por unidade e setor no fim do dia; depois média das unidades e dos dias |
| OS concluídas | Situação 8 com `status_at` no período |
| Prazo médio da OS | Da última autorização até a conclusão, nas OS concluídas no período |
| Custo das visitas | Total do painel Visitas com todas as etapas, nos contratos do usuário |
| Semanas | Segunda a domingo, 6 últimas, a atual incompleta. Abertas = data de criação da OS, sem as canceladas |

| Painel | Número |
|---|---|
| OS's / SS's / Programação / Visitas | em aberto / sem OS gerada / OS para hoje / em andamento |
| Cronograma / Calendário | OS na situação Autorizada / visitas no mês |
| Transportes | Total de despesas do mês, **sem** aluguel |
| Contratos | Ativos que terminam em até 30 dias |
| Avaliações | Visitas em aprovação técnica, de contrato com requisitos, ainda sem avaliação |
| Ociosidade | Média do mês do painel, com os turnos lançados. Sem turno lançado: traço |

O modelo dizia "das horas da semana" na Ociosidade, mas o painel só calcula por mês.

## 3. Comportamento da tela

- **Desenho:** igual ao modelo navegável, na largura toda: alertas e itens, "Hoje", mês e semanas, "Todos os painéis".
- **Alertas:** cartões numa linha no alto, que rola na horizontal quando não cabem. **Computador:** itens do selecionado logo abaixo, rolando dentro do cartão. **Celular:** os itens abrem em `BottomSheet`, e o botão voltar o fecha (`useBackToClose`).
- Cada alerta traz a contagem **total** e a lista completa, os mais antigos primeiro. A tela desenha 20 por vez e acrescenta mais conforme a rolagem.
- OS, visita e ativo abrem o próprio detalhe, e o voltar retorna à Central com o mesmo cartão aberto. OS e visitas mostram a empresa executora à esquerda e, no cabeçalho da lista, as empresas com a quantidade de cada uma no badge; tocar na empresa filtra a lista. Só o alerta de orçamentos tem o botão que abre o painel de origem; os demais painéis ficam em "Todos os painéis".
- **Carregando:** `Skeleton` por bloco. **Erro:** "Não foi possível carregar" com "Tentar de novo", só no bloco que falhou.
- **Sem internet:** aviso de que a Central precisa de conexão. Nunca mostrar zero no lugar de um dado que não carregou.
- Atualização: ao voltar à tela, pelo evento `refresh_dashboard` e a cada 5 minutos. Não assina o tempo real.
- Visual conforme `design-system/siges/MASTER.md`, nos temas claro e escuro.

## 4. Banco

**Arquivo:** `dev/supabase/migrations/20261305_central_gestao.sql`, com `_DOWN` e `_TESTE`. Confirmar o número livre na hora. Aplicação manual no SQL Editor.

1. Rota `dashboard_central` em `cfg_routes`, seguindo `20261110_create_orders_daily_schedules.sql` (inclusive o ajuste da sequência).
2. `fn_central_orders_overdue(p_days int, p_limit int)` → `jsonb` com `total`, `high_priority`, `without_date` e `items`.
3. `fn_central_assets_unavailable(p_limit int)` → `jsonb` com `total` e `items`, incluindo `since`.
4. `REVOKE` de `public`/`anon` e `GRANT EXECUTE` para `authenticated`.

Núcleo da função de OS (**rascunho, ainda não executado**):

```sql
WITH abertas AS (
    SELECT o.id, o.order_mask, o.unit_description, o.priority_code,
           o.requested_services, o.status_id, o.status_at
      FROM public.v_orders o
     WHERE o.status_id IN (3, 4, 5)
       AND o.parent_id IS NOT NULL      -- mesma regra de "OS" do getDashboardStats
), datas AS (
    SELECT a.*,
           COALESCE(l.authorized_at, CASE WHEN a.status_id = 3 THEN a.status_at END) AS authorized_at
      FROM abertas a
      LEFT JOIN LATERAL (
          SELECT COALESCE(g.order_status_at, g.created_date) AS authorized_at
            FROM public.orders_statuses_logs g
           WHERE g.order_id = a.id AND g.order_status_id = 3
           ORDER BY g.id DESC
           LIMIT 1
      ) l ON true
)
SELECT d.*, (timezone('America/Sao_Paulo', now()))::date - d.authorized_at::date AS days
  FROM datas d;
```

O índice `idx_orders_statuses_logs_order_id` já existe. Medir com `EXPLAIN ANALYZE` antes de criar outro. Para o histórico de `assets_available`, medir primeiro: a tabela cresce a cada leitura e pode precisar de índice.

**Conferir no banco vivo antes de escrever:** tipos das colunas de data, existência de OS sem `parent_id` e se usuários de escopos diferentes veem linhas diferentes em `v_units_assets_tags` e `orders_daily_schedules`.

## 5. Código

| Arquivo | Mudança |
|---|---|
| `services/core/managementCentralService.ts` (novo) | Uma função por bloco. **Lança o erro**, nunca devolve vazio |
| `services/dataService.ts` | Proxies tipados no formato padrão |
| `utils/managementCentral.ts` (novo) | Ordem, textos e filtro dos alertas; limite de dias em uma constante |
| `views/Dashboards/ManagementCentralScreen.tsx` (novo) | Tela; um `useQuery` por bloco, com chaves `['management-central', ...]` |
| `components/dashboards/central/` (novo) | Lista de alertas, itens do alerta e bloco Hoje |
| `components/shell/managementNav.ts` e `components/dashboards/DashboardTabs.tsx` | Item "Central", primeiro da lista, nos dois (há teste de paridade) |
| `app/routes.tsx` e `App.tsx` | Tela com `lazyWithRetry`, tipo `Screen`, `case` e retorno de OS e visita |

Cuidados encontrados no código atual:

- `getMaterialsBelowMinStock` e `getActiveUsers` devolvem `[]` quando a consulta falha. Usadas direto, a Central diria "em dia" durante uma falha. Criar leituras que propaguem o erro, sem mudar as telas que já usam as atuais.
- `getMaterialsBelowMinStock` lê todas as linhas e filtra no aparelho. Conferir o limite de linhas da API, que pode cortar o resultado.
- `getOrderBudgetsOverview` traz todos os orçamentos. Para a Central, consultar só os `waiting`.
- Verificar como `services/offline/offlineLayer.ts` trata os métodos novos.

## 6. Etapas

Cada etapa termina com `npm run lint && npm test && npm run lint:eslint` sem erros.

1. **Conferência e banco.** Rodar a consulta da seção 7, confirmar o limite, escrever a migration e o teste SQL.
   *Pronto quando:* o usuário aplicou a migration e os totais batem com a conferência manual.
2. **Serviço e regras,** com testes antes do código.
   *Pronto quando:* os testes cobrem OS reautorizada, OS sem data, limite exato (30 não entra, 31 entra), virada do dia em São Paulo e erro propagado.
3. **Precisa de você:** tela, permissões e navegação.
   *Pronto quando:* cada perfil vê só os seus alertas, e OS e visita abrem e voltam para a Central.
4. **Hoje.**
   *Pronto quando:* os números batem com a Programação e com as visitas em andamento, inclusive num dia sem programação.
5. **Tela inicial de Gestão.** Quem tem `dashboard_central` passa a abrir Gestão pela Central. Muda `ENTRY_TABS` e a regra que reabre a última tela (`getLastManagementItem`). Fazer só depois da validação com os gestores.

### Validação na tela

- [ ] Conferir cinco OS atrasadas contra a data de autorização no Cronograma.
- [ ] Conferir uma OS solicitada há mais de 30 dias e autorizada há poucos: não pode aparecer.
- [ ] Comparar cada total com o painel de origem, com os mesmos critérios.
- [ ] Testar com administrador, gestor da contratante e usuário de prestadora.
- [ ] Testar sem internet e com um bloco falhando: não pode aparecer zero nem "Operação em dia".
- [ ] Testar em 390 px e no computador, nos dois temas, e o botão voltar do Android.

**Para desfazer:** o `_DOWN` de cada migration remove as funções e a rota. A permissão não esconde a tela do admin super.

## 7. Decisões

A primeira versão adotou as propostas 1 a 3. Elas ainda podem mudar depois da validação com os gestores.

| # | Decisão | Adotado |
|---|---|---|
| 1 | Quantos dias após a autorização a OS fica atrasada? | Mais de 30, para todas as prioridades |
| 2 | OS suspensa conta como atrasada? | Não |
| 3 | "Aguardando aprovação" inclui a etapa 2, que espera revisão? | Não; só aprovação técnica e financeira |
| 4 | A Central abre primeiro em Gestão? | Ainda não; proposta para a etapa 5 |

Para decidir o item 1 com números reais, rodar no SQL Editor (somente leitura):

```sql
WITH base AS (
    SELECT o.id,
           (timezone('America/Sao_Paulo', now()))::date
           - COALESCE(
               (SELECT COALESCE(g.order_status_at, g.created_date)
                  FROM public.orders_statuses_logs g
                 WHERE g.order_id = o.id AND g.order_status_id = 3
                 ORDER BY g.id DESC LIMIT 1),
               CASE WHEN o.status_id = 3 THEN o.status_at END)::date AS dias
      FROM public.v_orders o
     WHERE o.status_id IN (3, 4, 5) AND o.parent_id IS NOT NULL
)
SELECT count(*)                          AS abertas,
       count(*) FILTER (WHERE dias > 7)  AS mais_de_7,
       count(*) FILTER (WHERE dias > 15) AS mais_de_15,
       count(*) FILTER (WHERE dias > 30) AS mais_de_30,
       count(*) FILTER (WHERE dias IS NULL) AS sem_data
  FROM base;
```

No SQL Editor a consulta pode rodar sem o escopo de um usuário do app. Use o resultado para escolher o limite, não para conferir o total de um gestor. Se vier vazia, a `v_orders` filtrou por falta de usuário: trocar por `public.orders` e incluir `is_deleted = false`, se a coluna existir.
