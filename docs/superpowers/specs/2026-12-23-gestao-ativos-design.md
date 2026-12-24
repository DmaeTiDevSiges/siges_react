# Gestão de Ativos — desenho da primeira entrega

Data: 23/12/2026. Situação: **aprovado em 23/12/2026**.
Modelo clicável (dados fictícios): https://claude.ai/artifact/5t1T5W9goeGJssmTrpGtBZ

## Para que serve

Mostrar aos gestores quais equipamentos voltam a falhar, quanto custam e o que precisa de atenção,
para decidir manutenção, cobrança de prestadora e, mais adiante, substituição.
Público assumido: gestores. Líderes podem receber a permissão, mas a tela não é de programação de serviço.

## O que os dados mostraram (12 meses até 23/12/2026)

| Medida | Valor |
|---|---|
| Atendimentos de ativos / OS / ativos diferentes | 3.910 / 2.164 / 637 |
| Custo das visitas = soma do custo por ativo | R$ 3.099.144,06 |
| OS com causa Corretiva | 154 (R$ 609.012,24) |
| OS com causa Preventiva | 428 (R$ 363.378,55) |
| OS sem causa ou "(DESCONHECIDA)" | 381 (18%) |
| OS sem plano | 1.788 (83%) |
| Ativos com valor de compra | 16 de 16.125 |

Consequências:

- O **tipo** da OS é a disciplina (elétrica, mecânica...) e o **plano** quase nunca é preenchido.
  Só a **causa** separa falha dos demais serviços.
- Os 15 ativos com mais OS são todos do tipo DIVERSOS ou EDIFICACAO. Sem tirá-los, o ranking de falhas não serve.
- O custo já está gravado por ativo em cada visita (`orders_visits_assets.total_value`). Não há regra de divisão a criar.

## Objetivos

- Aba **Ativos** na barra de Gestão, com três abas internas: Visão geral, Falhas e Custos.
- Números que o gestor consiga conferir: todo total abre a lista de OS que o formou.

## Fora desta entrega

Preventivas, Parque, Movimentação, consertar ou trocar, previsão de gasto, nota de saúde, comparação de
ativos, relatório em PDF, avisos automáticos, aviso ao abrir a OS, uso sem internet.
A disponibilidade continua na aba Unidades.

## O que não pode acontecer

- Apresentar como falha o que é fiscalização, preventiva ou apoio.
- Alguém ver ativo ou custo fora do que já pode ver hoje.
- Esconder as OS sem causa: a quantidade aparece na tela.

## Regras

**Falha:** OS não excluída, com visita não cancelada, em ativo que é equipamento, e com causa marcada como falha.
Marcação inicial proposta:

| Conta como falha | Não conta |
|---|---|
| CORRETIVA, Ajustes corretivos, VANDALISMO, ERRO OPERACAO, MATERIAL ESTRANHO (213 OS, incluindo ainda não equipamentos) | Todas as outras, inclusive MAU TEMPO e FALTA ENERGIA ELETRICA (51 OS), que têm origem externa |

**Equipamento:** todo tipo de ativo, exceto DIVERSOS e EDIFICACAO.

**Contagem:** uma OS conta uma vez por ativo, mesmo com várias visitas.

**Retorno:** falha que começa em um dia posterior ao término da falha anterior do mesmo ativo, em outra OS,
e em até N dias. N selecionável: 30, 60 ou 90 dias; padrão 30.
OS simultâneas ou do mesmo dia no mesmo ativo são tratadas como o mesmo problema, não como retorno.
A OS anterior pode ter ocorrido antes do período filtrado.

**Qualidade do reparo por prestadora:** só causas CORRETIVA e Ajustes corretivos nas duas OS. O retorno é
atribuído à prestadora da OS **anterior**. Mostra sempre a quantidade; o percentual só a partir de 5 reparos; reparos com menos de N dias
desde o término ficam fora do percentual, porque ainda não houve tempo de retornarem.

**Custo:** soma do custo por ativo, sem as visitas com custo rejeitado. DIVERSOS e EDIFICACAO entram no total,
em linha separada "Não é equipamento", para o valor fechar com Gestão > Visitas.

**Data de referência:** início da visita. Dias calculados no horário de São Paulo.

## Telas

Filtros comuns às três abas: período (padrão: últimos 12 meses) e contrato, como em Orçamentos.

```
Gestão > Ativos          [Visão geral] [Falhas] [Custos]
                         [período] [contrato]
VISÃO GERAL
[Falhas] [Ativos com retorno] [Custo] [Alertas abertos]    (com variação sobre o período anterior)
Precisa de atenção
  Bomba 03 · EEE Norte     3 falhas, última há 4 dias
  Gerador 01 · ETA Sul     alerta aberto há 45 dias

FALHAS
[30 | 60 | 90 dias]     OS sem causa no período: 381 (não entram na conta)
Ativo        Unidade     Falhas  Retornos  Intervalo médio  Custo
Causas das falhas   |   Reparos por prestadora: feitos, voltaram, %

CUSTOS
Ranking por ativo   |   por unidade   |   por tipo   |   por marca
Não é equipamento (Diversos, Edificação): R$ ...
```

- **Precisa de atenção:** ativos com 2 ou mais falhas em 90 dias, ou alerta aberto há mais de 30 dias;
  no máximo 10, os com mais falhas primeiro.
- Alertas abertos mostram a situação atual e não seguem o período.
- Tocar no ativo abre um painel lateral com as falhas (data, OS, custo, causa, prestadora); dali se abre a OS
  ou a ficha do ativo. Tocar em um total abre a lista de OS que o formou.
- No celular, as tabelas viram cartões. Estados de carregamento, vazio e erro nas três abas.

## Alternativas consideradas

**Onde fica**
1. Uma aba única em Gestão: simples, mas não comporta as próximas partes.
2. Item próprio no menu lateral: mais espaço, porém já existe "Ativos" ali (a busca) e os nomes se confundiriam.
3. **Escolhida:** entrada na barra de Gestão com abas internas, igual a Transportes. É o módulo com abas
   que o usuário aprovou, sem novo item no menu.

**Onde calcular**
1. No aplicativo: baixa milhares de linhas e repete a regra em cada tela.
2. Tabela resumida e atualizada de tempos em tempos: rápida, mas desatualizada e com mais manutenção.
3. **Escolhida:** funções de leitura no banco, como o resumo de Gestão > Visitas. O volume (cerca de 4 mil
   atendimentos por ano) não justifica tabela resumida. O banco aplica permissão, escopo, classificação e
   soma dos custos e devolve só as falhas (algumas centenas de linhas); o aplicativo calcula os retornos em
   um único arquivo testado, o que permite trocar 30/60/90 dias sem nova consulta.

**Como marcar falha e equipamento**
1. Nomes fixos no código: quebra quando alguém renomeia uma causa.
2. **Escolhida:** marcação nas tabelas de causa e de tipo de ativo. Nesta entrega muda-se pelo banco;
   a edição em Ajustes pode vir depois.

## Construção

- **Banco:** uma migration, com a versão de desfazer, aplicada manualmente. Contém: `failure_kind`
  (`corrective`, `other` ou vazio) em `cfg_orders_causes_reasons`; `is_equipment` em `cfg_assets_types`; permissão `dashboard_assets` em
  `cfg_routes`; funções de leitura com `SECURITY INVOKER`, sem acesso para `anon`.
- **Aplicativo:** serviço próprio em `services/assets/`, exposto pelo `dataService`; telas em
  `views/Assets/`; leitura com `useQuery`; entrada em `DashboardTabs`, menu lateral, barra inferior e
  atalhos, incluindo quem só tem esta permissão.
- **Custos:** a aba Custos e os valores das demais seguem a mesma permissão `dashboard_assets`.
- **Testes:** SQL com casos de mesma OS com várias visitas, retorno no limite de N dias, falha anterior ao
  período, OS simultâneas ou do mesmo dia, causa que não é falha, ativo não equipamento e custo rejeitado; testes de tela para permissão,
  filtros, vazio e erro.

## A confirmar antes do plano

1. Quantos retornos restam sem as OS simultâneas. A contagem de 23/12/2026 deu 185 OS de falha em 172
   equipamentos e 85 / 93 / 97 retornos em 30 / 60 / 90 dias (51 equipamentos em 90 dias), mas incluía
   OS simultâneas e do mesmo dia. Conferir com a função pronta, antes de liberar a tela.
2. ~~Se as regras de acesso limitam o que cada perfil vê.~~ Conferido em 23/12/2026 no schema de referência:
   OS, visitas, ativos e alertas têm política "Universal Access" (qualquer usuário logado lê tudo). Por isso as
   funções conferem a permissão `dashboard_assets` e limitam aos contratos em que a pessoa é gestora ou
   visualizadora; o super admin vê todos. Fechar as tabelas em si é outro trabalho.
