# Estorno da aprovação financeira de visitas

Data: 21/12/2026. Status: aguardando aprovação.

## Por que

Hoje a aprovação financeira dos custos de uma visita é definitiva: não há como
sair de `approved`. Quando um custo foi aprovado com erro (um material ou
serviço lançado errado), a correção exige mexer no banco à mão. O estorno dá
um caminho oficial e rastreável para devolver a visita à contratada corrigir.

## Objetivos

- Na visita com custos aprovados, quem aprova pode estornar a aprovação,
  informando um motivo obrigatório.
- A visita volta como **custos rejeitados**, com o motivo do estorno. A
  contratada edita e reenvia pelo fluxo de rejeição que já existe.
- A tela mostra "Aprovação estornada por X em DD/MM: motivo".

## Fora do escopo

- Estornar para "aguardando aprovação" (sem destravar a edição).
- Histórico próprio de estornos: a auditoria geral (`audits_logs`) já grava a
  linha completa de antes e de depois de `orders_visits`, com o usuário.
- Permissão de perfil nova.

## Regras

Quem pode: os mesmos que aprovam, ou seja, o gestor do contrato da visita
(`contracts_managers`, papel `manager`; o `viewer` não pode) ou o admin super.

O estorno é recusado quando:
- os custos não estão `approved`;
- a visita está arquivada (`ov_is_filed`), cancelada ou excluída;
- algum serviço da visita tem nota fiscal vinculada
  (`orders_visits_services_invoices`);
- o motivo está vazio.

Ao estornar:
- `ov_costs_status` vira `rejected`;
- `ov_costs_rejected_at` / `_user_id` / `_rejection_reason` recebem o momento,
  o usuário e o motivo do estorno, para o fluxo de rejeição funcionar sem
  mudanças;
- os campos novos `ov_costs_reverted_at`, `ov_costs_reverted_user_id` e
  `ov_costs_reverted_reason` guardam que foi um estorno, não uma rejeição comum;
- o carimbo de aprovação (`ov_costs_approved_at`, `_user_id`) e o snapshot
  (`ov_costs_approved_total/services/materials/vehicles`,
  `ov_costs_vehicle_pending`, `ov_costs_vehicle_estimated`) são limpos. Os
  valores anteriores ficam na auditoria;
- como deixa de estar `approved`, a visita sai do total do mês por empresa no
  painel e volta a aceitar edição de custos e de nota fiscal.

No reenvio seguido de nova aprovação, os campos `ov_costs_reverted_*` ficam
como estão: a tela só mostra o aviso de estorno enquanto o status for
`rejected` e houver `ov_costs_reverted_at`.

## Abordagens consideradas

1. **Função no banco que faz o estorno de uma vez** (escolhida). Ela trava a
   visita, confere status, permissão (por `auth.uid()` → `users`), arquivamento
   e nota fiscal, e grava tudo numa transação. A regra vale mesmo para chamadas
   diretas ao banco, e ninguém vincula uma nota no meio da conferência. Segue o
   padrão de `fc_visit_service_open`.
2. Update direto do app em `visitsService`, como os outros passos da aprovação.
   Descartada: a conferência da nota e a gravação viram duas chamadas
   separadas, e a permissão fica só na tela.

## Como fica

- **Migration** (aplicada manualmente): colunas `ov_costs_reverted_*` em
  `orders_visits`; função `SECURITY DEFINER` de estorno; `v_orders_visits`
  ganha as colunas novas e o nome curto de quem estornou, ao final, por
  `CREATE OR REPLACE` (sem `DROP CASCADE`). Mais o arquivo `_DOWN`.
- **Serviço**: `revertVisitFinancialApproval(visitId, reason)` em
  `visitsService` chama a função; proxy tipado no `dataService`; o mapeamento
  da visita expõe os campos de estorno.
- **Tela** (`OrderVisitFinancialDetail`): com custos aprovados e o usuário
  aprovador (`isApprover`), o botão vermelho "Estornar aprovação" abre um
  modal de confirmação com motivo obrigatório. Se houver nota fiscal vinculada,
  o botão aparece desabilitado com a explicação. Visita arquivada: sem botão.
  Depois do estorno, o card de rejeitado mostra o aviso de estorno.
- **Offline**: o estorno é só online (como a aprovação); sem conexão o botão
  fica desabilitado.
- **Testes**: tela (botão por perfil/estado, motivo obrigatório, nota
  vinculada) e serviço (chamada da função, erro repassado).

## Fica para quem constrói

- Nome exato da função e da migration.
- Texto das mensagens de erro da função, em português, exibidas no toast.
- Se a verificação de nota vinculada para desabilitar o botão vem de uma
  consulta própria ou de dado já carregado na tela.
