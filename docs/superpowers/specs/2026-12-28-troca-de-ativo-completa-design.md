# Troca de ativo completa no relatório — desenho

Aprovado em 28/12/2026.

## Objetivo

"Trocar Ativo (Ativo Errado)" corrige um relatório lançado no ativo errado. Depois da troca, o banco
deve ficar como se o ativo certo tivesse sido escolhido desde o início, e o ativo errado deve voltar
ao que era. Hoje a troca atualiza o relatório e os materiais em gravações separadas e não mexe no
cadastro dos ativos.

O botão aparece com a visita Reportada, Revisada ou Rejeitada, ou com o relatório do ativo Revisado,
desde que o ativo não esteja movido nem arquivado. As regras abaixo para visita aprovada e ativo movido
continuam na função do banco, mas a tela não chega a elas com esse critério.

## Regras

1. **Tudo ou nada:** uma função no banco faz a troca em uma transação.
2. **Relatório:** passa para o ativo certo, com a origem (local, situação, prioridade) dele. Fotos,
   comentários, atividades, horímetro, valores e aprovação ficam. O motivo de não informar o
   horímetro só é limpo em rascunho ou rejeitado, quando ainda pode ser preenchido de novo.
3. **Materiais:** acompanham a troca; o estoque não muda.
4. **Movimentação:** passa para o ativo certo. O que a movimentação não mudou vem do ativo certo.
5. **Movimentação já aplicada pela aprovação:** o ativo errado volta à origem gravada no relatório e o
   ativo certo recebe o destino. Se a aprovação foi estornada, o errado volta e o certo só é movido na
   nova aprovação.
6. **Plano de manutenção de outro tipo de ativo:** checklist preenchido bloqueia; vazio, o plano é
   retirado do relatório (e da visita, se nenhum outro ativo dela o usa).
7. **Capa:** se a capa do ativo errado é uma foto deste relatório, ela é retirada.
8. **Alertas:** continuam no ativo em que foram abertos.
9. **Bloqueios:** visita ou relatório arquivado; ativo certo já na visita; ativo errado alterado depois
   da aprovação. Ativo certo com situação mais recente que a movimentação aprovada não bloqueia: o
   relatório é trocado e o cadastro dele fica como está.
10. **Confirmação:** a tela lista o que vai mudar antes de gravar.

Limite: o comentário que o ativo errado tinha antes da movimentação não está no relatório; o campo
fica vazio (o valor antigo continua no log de auditoria).

## Abordagens

- **Função no banco (escolhida):** única que garante tudo ou nada; a mesma função calcula a prévia.
  Exige migration.
- **Gravações pelo app:** sem migration, mas uma falha no meio deixa os dois ativos inconsistentes.
- **Estornar, trocar e reaprovar:** reaproveita o que existe, mas apaga a situação dos custos da visita.

## Partes

- Migration `20261295_fn_order_visit_asset_swap.sql` (com `_DOWN` e `_TESTE`): função
  `fn_order_visit_asset_swap(p_ova_id, p_new_asset_id, p_confirm)`. Sem confirmar, só devolve o resumo.
- `visitsService.previewOrderVisitAssetSwap` e `changeOrderVisitAsset`, com proxy no `dataService`;
  só com internet.
- `useReportSwap` pede a prévia e `AssetReportSwapConfirm` mostra o resumo.
