# Sincronização offline: baixar só quando houver alteração

Status: desenho aprovado em 03/12/2026. Entrega 1 concluída no código; migration `20261221` aplicada e testada (TESTE OK) em 03/12/2026.

## Objetivo

O download automático passa a baixar de novo um grupo de dados apenas quando algum
registro das tabelas que o alimentam muda. Hoje parte dos grupos é baixada por prazo
(6 h; visitas em andamento a cada 30 min), e as unidades por cliente podem ficar até
7 dias desatualizadas.

**Não faz parte:** sincronização registro a registro, Realtime, mudança no envio da fila
(outbox) ou no formato do cache. A ordem de leitura das telas só muda nos cadastros de apoio.

**Seria falha:** o aparelho deixar de baixar um dado que mudou.

## Abordagens

| Abordagem | Prós | Contras |
|---|---|---|
| A. Ampliar a função atual (contagem + maior data, ou md5) | Sem gatilhos | Várias tabelas não têm `updated_at` (ex.: `cfg_systems`, `cfg_units_statuses`, vínculos de setores) ou não há garantia de que seja atualizado; md5 de tabelas grandes a cada 5 min por aparelho pesa no banco |
| **B. Tabela de versões mantida por gatilhos (recomendada)** | Pega inclusão, alteração e exclusão física sem depender de datas; consulta barata | Um gatilho por tabela monitorada; gravações simultâneas na mesma chave esperam uma à outra até o commit |

## Desenho (B)

### Banco

- Tabela `offline_data_versions (grupo text, chave bigint, versao bigint, alterado_em)`,
  chave primária `(grupo, chave)`; `chave = 0` quando o grupo é global.
- Gatilhos `AFTER INSERT/UPDATE/DELETE` incrementam a versão na mesma transação
  (a versão nova só fica visível junto com o dado). Em `UPDATE` que troca a unidade ou
  a visita, incrementam a chave antiga e a nova.
- `fn_offline_change_versions_v2` devolve as versões pedidas. A função atual continua,
  para os APKs já instalados.

### Grupos

| Grupo | Chave | Origem |
|---|---|---|
| Apoio (motivos, causas, equipes) | global | tabelas de motivos e causas, `cfg_teams` |
| Pesquisa de unidades | global | `units`, `clients`, `cfg_systems`, `cfg_units_types`, `cfg_units_statuses` |
| Unidades por cliente | global | `units`, `cfg_units_types`, `cfg_systems`, status de unidades |
| Disponibilidade: cadastros | global | `units`, motivos de indisponibilidade, empresas, usuários |
| Disponibilidade: situação | por unidade | `cfg_units_assets_tags`, `cfg_units_assets_tags_links` |
| Filtros dos dashboards | global | `cfg_orders_types`, `cfg_orders_types_subs`, `cfg_orders_objects`, `cfg_orders_plans`, `cfg_assets_tags`, `cfg_assets_tags_subs`, `cfg_orders_visits_processing`, `cfg_departments`, `users` (líderes) |
| Cadastros da visita | global | `cfg_assets_statuses`, `cfg_assets_priorities`, `contracts_services`, `cfg_services`, `cfg_companies_jobs`, `users` (cargos) |
| Visita em andamento | por visita | `orders_visits` e tabelas filhas (ativos, atividades, materiais, veículos, equipe, serviços, checklist, avaliações) |

Planos de manutenção (com seções e atividades), atividades por tipo de OS, materiais, veículos e
usuários já têm versão na função atual (`fn_offline_change_versions`, 20261122) e continuam nela.

Em `users`, os grupos novos só mudam com alteração nas colunas que as telas usam (nome, empresa,
departamento, cargo e situação), nunca com `last_online`. Os nomes das colunas serão conferidos
no banco vivo.

A lista exata de tabelas de cada grupo (inclusive as que estão por trás das views) será
conferida no banco vivo antes de escrever a migration.

### App

- Cada grupo é baixado quando é novo, quando a versão mudou ou após 7 dias (garantia).
- Disponibilidade: só as unidades que mudaram são baixadas e substituídas na base local.
- Visita: o pacote é refeito só se a versão dela mudou. Abrir o app e reconectar deixam
  de forçar o download; "atualizar manualmente" continua forçando.
- A regra atual de não baixar visita com alterações não enviadas permanece.
- Sem a migration aplicada, o app mantém o comportamento de hoje.

### Cadastros de apoio: leitura primeiro no aparelho

Vale para motivos de suspensão, causas da OS e equipes. Visita e disponibilidade continuam
"rede primeiro".

- Havendo cópia no aparelho, a tela a usa na hora, mesmo online. Sem cópia, lê do servidor.
- A versão do grupo Apoio é conferida em segundo plano na rodada automática e também ao
  abrir uma tela que usa esses cadastros, inclusive fora do Meu Painel. Se mudou, a cópia é
  baixada de novo e a tela aberta é atualizada.
- Quem altera um desses cadastros no próprio aparelho vê a mudança em seguida (a gravação
  atualiza a cópia).
- Sem a migration aplicada ou sem modo offline no aparelho, continua como hoje.
- Consequência aceita: uma opção recém-criada ou desativada pode aparecer com o valor
  antigo até a conferência terminar.

### Entregas

1. Infraestrutura + disponibilidade.
2. Visitas em andamento.
3. Apoio (incluindo a leitura primeiro no aparelho), pesquisa de unidades e unidades por
   cliente.

4. Filtros dos dashboards e cadastros da visita (grupos acrescentados em 03/12/2026).

## Ordem conjunta com a leitura no aparelho primeiro

Definida em 03/12/2026. Desenho:
[leitura no aparelho primeiro](superpowers/specs/2026-12-03-leitura-aparelho-primeiro-design.md).

1. Versões, entrega 1 (infraestrutura + disponibilidade).
2. Leitura no aparelho, entregas 1 e 2 (buscas de catálogo e prazo de 2 s).
3. Versões, entregas 2, 3 e 4.
4. Leitura no aparelho, entregas 3 e 4 (cadastros, filtros dos dashboards e disponibilidade).

Cada entrega tem migration própria (com `_DOWN`), aplicada manualmente, e testes do
plano de download (função pura).

## Riscos

- **Tabela esquecida num grupo:** dado desatualizado até 7 dias. Mitigação: conferir as
  consultas e views no banco vivo e testar cada tabela.
- **Disputa na linha de versão:** relevante em gravações em lote nos grupos globais.
  Revisar as rotinas em lote antes de criar os gatilhos.
- Dados da visita que vêm de cadastros gerais (contrato, planos, usuários) não mudam a
  versão da visita; seguem a versão do próprio grupo ou o prazo de garantia. O pacote
  mantém um prazo máximo de 24 h para cobri-los.
