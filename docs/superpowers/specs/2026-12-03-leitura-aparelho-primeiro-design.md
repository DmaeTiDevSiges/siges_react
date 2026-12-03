# Leitura no aparelho primeiro (conexão lenta)

Status: desenho aprovado em 03/12/2026. Entregas 1 e 2 com código pronto; falta o teste no aparelho. Plano das entregas 1 e 2 em `docs/superpowers/plans/2026-12-03-leitura-aparelho-primeiro.md`.

## Intenção

Em campo, a conexão lenta hoje é pior que a falta dela: as leituras são "rede primeiro" e só
caem na cópia local quando a rede falha, o que pode levar 30 s (`OFFLINE_READ_TIMEOUT_MS`).
O objetivo é agilizar o preenchimento usando o que já está no aparelho.

**Objetivo:** com o dado no aparelho, o técnico não espera mais que cerca de 2 s por ele.

**Não faz parte:** baixar dados novos, mudar a fila de envio (outbox), o formato do cache,
o banco ou o comportamento sem modo offline.

**Seria falha:** a busca esconder um item que existe no servidor; um dado antigo sobrescrever
uma alteração do técnico; uma permissão ou trava ser decidida por cópia antiga.

## Abordagens

| Abordagem | A favor | Contra |
|---|---|---|
| A. Prazo curto em todas as leituras | Mudança só na camada offline | Ainda há espera, que se soma em leituras em sequência |
| B. Aparelho primeiro em tudo | O mais rápido | Cada tela precisaria se recarregar; risco com dado em digitação e status antigo |
| **C. Misto, por tipo de dado (escolhida)** | Rápido onde o dado muda pouco, cauteloso onde muda muito | Mais de uma regra para manter |

## Regras

Valem só com o modo offline ativo no aparelho. Sem conexão, tudo continua como hoje.

### 1. Buscas de catálogo: aparelho primeiro

| Busca | Responde pelo aparelho quando | Caso contrário |
|---|---|---|
| Materiais (`getAvailableMaterials`) | há catálogo do fornecedor informado | servidor |
| Veículos (`searchVehicles`) | há catálogo da empresa informada | servidor |
| Ativos (`getAssets`) | há unidade informada, o catálogo dela está no aparelho e não há setor nem escopo de clientes | prazo curto (regra 2) |
| Unidades (`searchUnits`) | nunca | prazo curto (regra 2) |

- O servidor também é consultado quando a busca local volta vazia, ou quando o catálogo
  atingiu o teto (10.000 materiais, 1.000 veículos) e pode estar incompleto.
- Se essa consulta falhar ou passar do prazo, vale o resultado local.
- Busca de ativos sem unidade e busca de unidades vão ao servidor porque o aparelho só tem os
  ativos das unidades baixadas: responder por ele esconderia itens.
- Na busca de materiais, a tela informa a data do catálogo quando o estoque vier do aparelho.

### 2. Dados vivos da visita: prazo curto

Vale para as demais leituras de `OFFLINE_READ_METHODS` que não estão nas regras 3 e 5
(visita, ativos da visita, materiais lançados, equipe, veículos, serviços, checklist, alertas).

- Com cópia no aparelho: o servidor tem 2 s. Passado o prazo, a tela recebe a cópia.
- A requisição continua; quando responder, só atualiza o aparelho. A tela aberta mostra o
  dado novo na próxima leitura.
- Sem cópia: espera o servidor, como hoje.
- A resposta atrasada é descartada se houve gravação desde o início da leitura, ou se há
  operação pendente na fila para o registro.

### 3. Cadastros estáveis: aparelho primeiro

Atividades por tipo de OS, planos de manutenção (planos, seções e atividades), status e
prioridades de ativo, serviços do contrato, usuários e cargos.

- Havendo cópia, a tela a recebe na hora e o aparelho é atualizado em segundo plano.
- No máximo uma atualização em segundo plano por consulta a cada 5 min.
- Sem cópia: servidor.
- Motivos, causas e equipes seguem a entrega 3 de
  [PLANO_SINCRONIZACAO_OFFLINE_VERSOES.md](../../PLANO_SINCRONIZACAO_OFFLINE_VERSOES.md),
  que já define a mesma regra para eles. As duas frentes usam o mesmo mecanismo.
- Consequência aceita: um cadastro recém-alterado pode aparecer antigo até a leitura seguinte.

### 4. Disponibilidade: prazo curto sobre a base local

A disponibilidade não usa o cache por consulta: tem base própria, baixada em lote, sobre a qual
os informes da fila são aplicados na leitura (`offlineAvailabilityReads.ts`). Hoje, com conexão,
vai sempre ao servidor, salvo em unidade com informe pendente; a base só vale sem conexão.

Vale para `getUnits`, `getUnitById`, `getUnitAssetTags`, `getUnitAssetTagsItems`,
`getUnitAssetTagItemById` e `getUnitAssetTagCascadeInfo`.

- Com base no aparelho: o servidor tem 2 s. Passado o prazo, ou em erro de rede, a tela recebe
  a leitura da base com os informes pendentes aplicados.
- A atualização da unidade no aparelho continua como hoje (`refreshUnitOnDevice`).
- Unidade com informe pendente continua saindo da base, sem consultar o servidor.
- Quando a resposta vier da base, a tela informa a data dela, porque a situação muda ao longo
  do dia.
- Sem base: servidor, como hoje.
- Motivos de indisponibilidade (`getAssetsUnavailableReasons`) são cadastro: seguem a regra 3.

### 5. Sem mudança

Travas, permissões, gestores de contrato, exigências e avaliações de aprovação, e todas as
gravações.

### Filtros dos dashboards (acréscimo de 03/12/2026, entrega 3)

Entram no cache e no download automático apenas as **opções dos filtros**, não os resultados dos
dashboards, que continuam vindo do servidor. Sem conexão, os filtros abrem, mas o painel não é
calculado.

| Opções do filtro | Método | Tabelas e views | Regra | Já baixado hoje |
|---|---|---|---|---|
| Sistemas e tipos de unidade | `getSystemsParent`, `getSystems`, `getUnitTypesParent`, `getUnitTypes` | `cfg_systems`, `cfg_units_types` | 3 | sim |
| Clientes | `getClients` | `clients` | 3 | sim |
| Equipes e causas | `getTeams`, `getCauseReasons`, `getOrderCauseReasons` | `cfg_teams`, `v_orders_causes_reasons` | V | sim |
| Planos de manutenção | `getMaintenancePlans` | `maintenances_plans` | 3 | por tipo de ativo; conferir os argumentos da tela |
| Tipos e subtipos de OS | `getOrderTypes`, `getOrderSubTypesByType` | `cfg_orders_types`, `cfg_orders_types_subs` | 3 | não |
| Objetos e planos de OS | `getOrdersObjects`, `getPlans` | `cfg_orders_objects`, `cfg_orders_plans` | 3 | não |
| Setores e subsetores | `getAssetTags`, `getAssetTagSubs` | `v_assets_tags`, `cfg_assets_tags`, `cfg_assets_tags_subs` | 3 | não |
| Etapas de processamento | `getProcessingConfigurations` | `cfg_orders_visits_processing` | 3 | não |
| Líderes e departamentos | `getLeadersByCompany`, `getDepartmentsWithLeaders` | `users`, `cfg_departments` | 3 | não |
| Contratos do usuário | `getContracts`, `getManagedContracts`, `getContractsForVisitsDashboard` | `contracts`, `contracts_managers` | 2 (dependem do acesso do usuário) | não |

- O modo offline só existe no APK: na web, os filtros continuam como hoje.
- Os argumentos do download precisam ser os mesmos das telas, porque o cache é por argumentos.

## Entregas

1. Buscas de catálogo (regra 1).
2. Prazo curto (regra 2).
3. Cadastros estáveis (regra 3) e opções dos filtros dos dashboards.
4. Disponibilidade (regra 4).

A ordem em relação ao [plano de versões](../../PLANO_SINCRONIZACAO_OFFLINE_VERSOES.md) está na
seção "Ordem conjunta" dele: a entrega 1 das versões vem antes das entregas 1 e 2 daqui, e as
entregas 2 a 4 das versões vêm antes das entregas 3 e 4 daqui.

## Testes

- Decisão de qual fonte usar em função pura, testada em `*.test.ts`.
- Casos obrigatórios: catálogo ausente, vazio ou no teto; servidor lento, com erro de rede e
  com erro de permissão (o erro continua subindo); gravação durante uma leitura atrasada.
- Teste no aparelho com rede limitada, para ajustar os 2 s.

## A critério da implementação

Organização do código dentro de `services/offline/`, como medir o prazo e onde mostrar a data
do catálogo. Nenhuma migration é necessária.

## Anexo: dados baixados hoje

Levantado nas consultas do código. Nomes com `v_` são views; as tabelas por trás delas não
estão todas listadas. Conferir no banco vivo antes de usar em migration.

**Regra:** 1 aparelho primeiro nas buscas · 2 prazo curto · 3 cadastro no aparelho primeiro ·
4 disponibilidade · 5 sem mudança · V plano de versões.

### Visita em andamento

| Informação | Tabelas e views | Regra |
|---|---|---|
| Visita | `orders_visits`, `v_orders_visits`, `v_orders`, `contracts` | 2 |
| Ativos da visita | `orders_visits_assets`, `v_orders_visits_assets` | 2 |
| Atividades e respostas do checklist | `orders_visits_assets_activities` | 2 |
| Materiais lançados | `v_orders_visits_assets_materials` | 2 |
| Serviços lançados | `v_orders_visits_services` | 2 |
| Veículos e odômetro | `v_orders_visits_vehicles`, `orders_visits_vehicles` | 2 |
| Equipe | `orders_visits_teams`, `users` | 2 |
| Alertas do ativo | `assets_alerts` | 2 |
| Avaliações e exigências | `v_orders_visits_evaluations`, `v_contracts_evaluation_requirements` | 5 |
| Gestores do contrato | `contracts_managers` | 5 |

### Catálogos de busca

| Informação | Tabelas e views | Regra |
|---|---|---|
| Materiais do fornecedor | `v_materials` | 1 |
| Veículos da empresa | `v_vehicles` | 1 |
| Ativos por unidade | `v_assets` | 1 |
| Unidades (pesquisa) | `v_units` | 2 |

### Cadastros

| Informação | Tabelas e views | Regra |
|---|---|---|
| Atividades por tipo de OS | `cfg_activities`, `cfg_orders_types_activities` | 3 |
| Planos de manutenção | `maintenances_plans`, `maintenances_plans_sections`, `maintenances_plans_sections_activities` | 3 |
| Status e prioridades de ativo | `cfg_assets_statuses`, `cfg_assets_priorities` | 3 |
| Serviços do contrato | `v_contracts_services` | 3 |
| Usuários e cargos | `users`, `cfg_companies`, tabela de cargos (`companyJobsService`) | 3 |
| Motivos, causas e equipes | `cfg_orders_suspended_reasons`, `v_orders_causes_reasons`, `cfg_teams` | V |
| Clientes, sistemas, tipos e status de unidade | `clients`, `cfg_systems`, `cfg_units_types`, `v_units_statuses`, `units` | 2 |
| Setores das unidades | `cfg_units_assets_tags`, `cfg_assets_tags_subs_locations` | 2 |
| Manuais (só a lista) | `v_technicals_manuals`, `technicals_manuals_assets` | 2 |

### Outros módulos

| Informação | Tabelas, views e funções | Regra |
|---|---|---|
| Meu Painel | `v_orders`, `v_orders_visits`, `orders_visits_chat`, `orders_visits_chat_participants`, `cfg_teams`, `leader_monthly_scores`, `v_users`, `fn_orders_daily_schedule_my_day` | 2 |
| Abastecimento e locação | `cfg_vehicles_costs_types`, `vehicles_monthly_expenses`, `cfg_vehicles_rentals_contracts`, `vehicles_rentals_periods` | 2 |
| Disponibilidade: unidades e situação | `units`, `clients`, `cfg_units_assets_tags`, `cfg_units_assets_tags_links`, `users`, `v_companies` | 4 |
| Disponibilidade: motivos | `cfg_assets_unavailable_reasons` | 3 |
| Permissões | `fc_get_user_permissions` | 5 |
