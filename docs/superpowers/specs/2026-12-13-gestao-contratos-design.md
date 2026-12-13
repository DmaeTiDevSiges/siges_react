# Gestão de Contratos (acompanhamento) — design

## Intenção
Dar ao gestor uma visão única de acompanhamento dos contratos: quanto já foi executado, saldo, prazo e pendências. Hoje existem lista/form/detalhe (`views/Contracts/`), mas nada mostra consumo, saldo ou vencimentos.

## Escopo
**Objetivos:** painel de indicadores, tabela por contrato com execução/saldo/prazo, alertas, detalhe com abas de leitura.
**Não-objetivos:** aditivos, reajustes, medições e faturamento (administração do contrato). Ficam para uma etapa futura, se pedidos.
**Anti-objetivo:** duplicar cadastro; a edição continua no `ContractForm` atual.

## Abordagens consideradas
1. **View/RPC no servidor que agrega o executado por contrato** (escolhida): números consistentes, uma consulta, leve no mobile.
2. Agregar no cliente a partir das visitas: simples, mas lento e inconsistente com escopo por cliente.
3. Tabela materializada/cron: desnecessário para o volume atual.

## Design
- **Painel (topo):** contratos ativos, valor contratado, valor executado, saldo, vencendo em 30/60/90 dias.
- **Tabela:** cliente, vigência com semáforo, valor, % executado (barra), saldo, gestor. Filtros: status, cliente, vencimento.
- **Alertas:** a vencer, saldo abaixo de limite, sem gestor. O limite de saldo começa como constante (proposta minha: 20%), ajustável depois.
- **Detalhe com abas (somente leitura):** resumo + execução mensal (gráfico), serviços e preços, gestores, avaliações/requisitos, visitas e veículos vinculados.
- **Dados:** view/RPC nova com `security_invoker`, escopo por cliente via `useClientScope`; executado = soma dos totais das visitas do contrato (regra exata a confirmar lendo os totais de visita já existentes). Migration aplicada manualmente pelo usuário.
- **Código:** `services/contracts/contractsManagementService.ts` + proxy no `dataService`; `useQuery` com chave `['contracts-management', ...]` e `useLiveInvalidation`; telas em `views/Contracts/`, rota em `app/routes.tsx`; datas com `formatDateInBrazil`.

## Chamadas minhas (a revisar)
- Limite de saldo de 20%.
- Definição de "executado" a validar no plano contra o cálculo de total da visita.
- Reaproveitar `ContractDetails` como base das abas, em vez de criar tela paralela.
