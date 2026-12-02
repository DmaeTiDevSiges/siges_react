# Gráfico de custos mensais por contrato (dashboard de visitas) — design (curto)

## Intenção
No dashboard de visitas (contrato único), exibir à direita do campo Período um gráfico de **linhas**
com os custos mensais do contrato: **Aprovado** (mês da data da visita) e **Arquivado** (mês de
`ov_approved_filed_at`). Hover mostra detalhes. Serve para ver o que foi aprovado e ainda não foi pago/arquivado.

## Objetivos
- Duas séries mensais, últimos 12 meses até o fim do período selecionado.
- Tooltip no hover: mês, aprovado (R$), arquivado (R$), diferença (aprovado − arquivado), nº de visitas.
- Respeita contrato e demais filtros aplicados; **ignora o intervalo do Período** (um mês daria 1 ponto).

## Não-objetivos
- Outras métricas (rejeitado, pendente), exportação, drill-down por clique, nova biblioteca de gráficos.

## Suposições (do assistente; confirmar)
- Valor = `ov_total_value` (em `v_orders_visits`).
- "Data da visita" = `ov_started_at`.
- Aprovada = condição real de "Aprovada" já usada no dashboard (conferir no código/`ov_costs_status`).
- Visitas excluídas/canceladas (`ov_is_deleted`, `is_canceled`) ficam fora.

## Abordagens
A) Agregar no cliente com dados já carregados — só cobre o período; descartada.
B) **Escolhida:** serviço leve + TanStack Query; busca só colunas necessárias dos últimos 12 meses com os
   filtros e soma por mês no cliente. Sem migration.
C) RPC/view Postgres agrupando por mês — menos tráfego, mas exige migration manual; só se o volume exigir.

## Design
- **Serviço** `services/orders/visitsService.ts`: `getMonthlyCostsByContract(filters, endDate)` → `{ month: 'YYYY-MM', approved, filed, count }[]`
  (12 meses, meses vazios com 0). Proxy no `dataService` no formato padrão. Agregação em função pura testável
  (`utils`/serviço), usando datas em horário de São Paulo.
- **Hook** `useMonthlyCostsChart` (`useQuery`, chave `['visits-monthly-costs', filtros, fim]`); invalidar junto com
  as queries de visitas após arquivamento.
- **Componente** `components/ordersVisits/MonthlyCostsChart.tsx`: SVG próprio, 2 linhas, eixo X por mês
  (`formatDateInBrazil`), hover com linha-guia e tooltip, estados loading/vazio/erro. Altura ~ a da faixa do período;
  em tela estreita desce para baixo do período.
- **Integração**: `OrdersVisitsDashboardAdmin.tsx` ao lado do Período (via `FilterBarResponsive` ou irmão no layout).
- **Offline**: exige conexão; sem rede mostra estado vazio discreto.
- **Testes**: agregação (meses vazios, virada de ano, fuso), serviço (filtros), componente (tooltip no hover).

## Deixado ao implementador
Cores/espessura (seguir `design-system/MASTER.md`), formato compacto do eixo Y (R$ mil), ponto de montagem exato no layout.
