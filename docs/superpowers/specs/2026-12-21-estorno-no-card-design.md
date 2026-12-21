# Estorno da aprovação financeira pelo card da visita

Data: 21/12/2026. Status: aprovado.

## Por que
Estornar sem abrir visita por visita, direto da lista em **Gestão → Visitas**,
e ver o motivo de uma rejeição sem abrir a visita. Continua o estorno da
aprovação financeira (spec `2026-12-21-estorno-aprovacao-financeira-design.md`).

## Objetivos
- Nos cards de **Gestão → Visitas** (`OrdersVisitsDashboardAdmin`), um botão
  "Estornar aprovação" (ícone vermelho na linha de ações do topo, ao lado do PDF).
- Ao passar o mouse no "TOTAL REJEITADO" do card, mostrar o motivo.

## Fora do escopo
- Botão nas outras 5 telas que usam o mesmo card.
- Motivo no celular (sem hover; continua na aba Financeiro).
- Permissão nova de perfil.

## Regras
- **Quem vê o botão:** mesma regra da aba Financeiro: gestor do contrato da
  visita (`contracts_managers.role = 'manager'`, não excluído) ou admin super.
  A função `fc_visit_costs_revert` continua sendo a regra de verdade.
- **Quando aparece:** custos `approved` e visita não arquivada. Sem internet,
  desabilitado.
- **Clique:** não abre a visita; abre o mesmo modal da aba Financeiro (motivo
  obrigatório). O modal vira componente compartilhado pelos dois lugares.
- **Depois:** a lista e o resumo recarregam.
- **Tooltip:** com custos `rejected` e motivo preenchido, a caixa do total
  ganha um ícone ⓘ e o título "Motivo: …". Serve para rejeição comum e para
  estorno, que gravam o motivo no mesmo campo (`ov_costs_rejection_reason`).

## Abordagens
1. **Botão no card, ligado por props só em Gestão → Visitas** (escolhida). A
   tela busca uma vez os contratos em que o usuário é gestor e passa ao card
   se pode estornar e o que fazer depois. As outras telas não mudam.
2. Card decide sozinho (busca permissão por card). Descartada: uma consulta
   por card e o botão apareceria nas 6 telas.

## Fica para quem constrói
- Ícone exato do botão.
