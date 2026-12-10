# Custos a Enviar x Custos em Análise (Gestão > Visitas)

Aprovado em 09/12/2026.

**Intenção:** separar, entre as visitas aprovadas tecnicamente e não arquivadas, as que ainda
precisam ter os custos enviados das que já foram enviadas e aguardam o cliente.

| Card | Filtro | `ov_costs_status` |
|---|---|---|
| Custos a Enviar | `costs-pending` | nulo, `pending` |
| Custos em Análise | `costs-waiting` (novo) | `waiting` |

**Ordem dos cards:** … Custos a Enviar, Custos em Análise, Custos Rejeitados, Aprovada …
Ícone do novo card: `hourglass_top`, âmbar. Mesmo comportamento dos outros (contador, valor,
filtro, PDF, apropriações).

**Também muda:** resumo no navegador, filtro da lista, RPC
`fn_orders_visits_dashboard_summary` (migration aplicada à mão; chave nova `costsWaiting`) e o
resumo do `workers/hermes-mcp`.

**Não muda:** fluxo de envio/aprovação de custos, Rejeitados, Aprovada, Arquivada.

## Abordagens

1. Filtro próprio `costs-waiting` (escolhida): filtra e soma cada grupo.
2. Etiqueta dentro do card atual: menos código, mas não filtra nem soma separado.
