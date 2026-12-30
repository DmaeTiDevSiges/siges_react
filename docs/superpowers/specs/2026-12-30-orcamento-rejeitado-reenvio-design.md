# Orçamento rejeitado: editar o final e reenviar para análise

Aprovado em 30/12/2026. Complementa `2026-12-17-orcamentos-os-design.md`.

**Objetivo:** depois de uma rejeição, corrigir o orçamento final (valores e documentos) e devolvê-lo
para análise no mesmo orçamento, sem criar outro.

## Regras

- Rejeitado, para quem tem "ver" em `orders_budgets_send_to_approve`: aparecem **Editar**
  (coluna Final), mesmo que ainda não exista orçamento final, e, para quem aprova e rejeita, **Cancelar orçamento**. Salvar mantém a situação "Rejeitado".
- **Reenviar para Análise** só aparece depois da edição (`final_proposed_at > decided_at`), com confirmação.
  **Editar** continua visível junto com ele, para novas correções antes do reenvio.
- O reenvio volta a situação para "Em análise", renova a data de envio e notifica os gestores do contrato
  com os valores inicial e final. Contrato sem gestores não impede o reenvio.
- O motivo continua no cartão durante a nova análise, como "Rejeição anterior". A decisão seguinte o substitui.
- O orçamento inicial continua bloqueado. As regras valem também no banco.

## Cancelado (nova situação, `cancelled`)

- Só um rejeitado pode ser cancelado, por quem aprova e rejeita ("ver" em
  `orders_budgets_approve_disapprove`, migration `20261301`), com
  confirmação e observação opcional. É definitivo: não edita, não reenvia e não reabre.
- O cartão mostra quem cancelou, quando, a observação e o motivo da rejeição.
- Gestores do contrato e quem criou são notificados ("Orçamento Cancelado"), menos quem cancelou.
- Painel: filtro próprio "Cancelados"; o período vale para aprovados e cancelados, e os rejeitados
  aparecem sempre, porque aguardam correção. Cancelado não entra na economia.
- Nomes descartados: Encerrado (confunde com Aprovado) e Arquivado.
- Versões antigas do app não reconhecem a situação: publicar antes de cancelar o primeiro orçamento.

## Alternativas descartadas

- Reenviar ao salvar: não deixa revisar antes do envio.
- Voltar para rascunho: liberaria o valor inicial e a comparação se perderia.

## Plano

1. Migration `20261299`: anexo final e `fn_order_budget_propose_final` aceitam rejeitado; nova `fn_order_budget_resubmit`.
2. Serviço e fachada: `resubmitOrderBudget(id)`.
3. Regra `canResubmitBudget` em `utils/orderBudgets.ts`; botões e aviso no cartão; confirmação na aba; texto da janela.
4. Testes de cada parte; lint, Jest e ESLint.
