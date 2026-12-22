# Orçamentos vinculados à OS

Data: 2026-12-17 · Status: aprovado em 2026-12-17

Legenda: **[S]** decidido pelo solicitante; **[P]** proposta, a confirmar na leitura deste documento.

## 1. Intenção

Registrar orçamentos dentro de uma OS e, na aprovação, comparar o valor inicial (o que foi pedido) com o valor final (o que foi aprovado). [S]

Com isso se sabe quanto foi pedido, quanto foi aprovado e quanto a negociação reduziu. [P]

## 2. Escopo

**Objetivos**
- Cadastrar um ou mais orçamentos por OS, com documentos anexos. [S: vínculo à OS e anexos]
- Travar o valor inicial no envio e registrar o valor final na aprovação.
- Mostrar a diferença por orçamento e no total da OS.

**Fora desta etapa** [P]
- Itens detalhados dentro do orçamento.
- Exigir orçamento aprovado para autorizar a OS.
- Comparar o aprovado com o executado nas visitas.
- Orçamento em SS (só em OS), uso sem internet, notificações e painel geral.

**Seria um fracasso** se o valor inicial pudesse mudar depois do envio, ou se alguém sem permissão conseguisse aprovar.

## 3. Situação atual

- A OS não guarda orçamento com valores. Autorizar a OS pede equipe e plano.
- A aprovação financeira existe na visita: enviar, aprovar ou rejeitar, com os valores aprovados gravados. Aprova quem é gestor do contrato (papel `manager`) ou `isAdminSuper`. Essa regra hoje só existe na tela.
- Documentos de unidade já têm o padrão de anexo: arquivo no R2, registro no banco, RLS por permissão e exclusão lógica.

## 4. Abordagens

| Abordagem | A favor | Contra |
|---|---|---|
| **1. Tabelas próprias de orçamento e de documentos (proposta)** | Vários orçamentos por OS, histórico preservado, regras garantidas no banco | Tabelas e aba novas |
| 2. Campos de valor inicial e final na própria OS | Menos código | Um só orçamento por OS, sem histórico de rejeição nem complementos |
| 3. Aproveitar a aprovação de custos da visita | Tela pronta | Só existe depois da execução; o orçamento vem antes |

## 5. Regras

### Cadastro

| Campo | Regra |
|---|---|
| Empresa | A prestadora da OS (`orders.provider_company_id`), preenchida pelo banco e não editável. OS sem prestadora não recebe orçamento (migration `20261272`) [S] |
| Descrição | Obrigatória |
| Número | Opcional, referência da empresa |
| Data | Obrigatória, hoje por padrão |
| Validade | Opcional, igual ou posterior à data |
| Valores | Serviços, materiais e transporte, ≥ 0; o total é calculado |
| Observação | Opcional |
| Documentos | Vários por orçamento [S], opcionais [P] |

Usuário sem empresa cadastrada não cria orçamento e recebe uma mensagem explicando o motivo.

Desde a `20261272`, o rascunho não é exclusivo da empresa: quem enxerga o orçamento (empresa do orçamento, cliente ou gestor do contrato, super) e tem a permissão da rota edita, anexa, envia e exclui. O rascunho é visível para os mesmos que veem o orçamento enviado.

A empresa fica gravada no orçamento: se o usuário mudar de empresa depois, o orçamento não muda.

### Situações

`Rascunho → Em análise → Aprovado | Rejeitado`

| Passagem | Quem | O que acontece |
|---|---|---|
| Enviar para análise | Quem enxerga o orçamento e tem a permissão "ver" da rota `orders_budgets_send_to_approve` (desde a `20261275`; antes "editar") | Total precisa ser maior que zero. Valores iniciais, dados e documentos ficam travados |
| Aprovar | Quem tem a permissão "ver" da rota `orders_budgets_approve_disapprove` (super admin incluso; desde a `20261272`, antes era o gestor do contrato) | Quem aprova informa o que está aprovando: **orçamento inicial** (mesmo documento e mesmos valores) ou **novo orçamento** (anexa ao menos um documento novo e informa os valores finais; se algum for diferente do inicial, a justificativa é obrigatória). Gravado em `final_source`; os anexos da aprovação têm `stage = 'final'` (migration `20261271`) |
| Rejeitar | Mesmo aprovador | Motivo obrigatório |
| Aviso do envio | Automático | Ao enviar para análise, os gestores (role `manager`) do contrato da OS recebem 'Orçamento em Análise'; quem enviou não recebe (migration `20261278`) |
| Notificar alterações | Quem tem "ver" em `orders_budgets_send_to_approve` | Botão no card em toda a análise (destacado quando o final foi incluído/alterado e ainda não avisado). Avisa os gestores do contrato: 'Orçamento Final Alterado' com os valores, ou 'Orçamento em Análise' como lembrete sem final (migration `20261279`) |
| Aviso da decisão | Automático | Ao aprovar ou rejeitar, quem criou o orçamento e os gestores (role `manager`) do contrato recebem notificação no app ('Orçamento Aprovado' / 'Orçamento Rejeitado', dizendo quem decidiu); quem decidiu nunca recebe. Tocar abre a OS na aba Orçamentos (migrations `20261277` e `20261280`) |
| Orçamento final (em análise) | Quem tem "ver" em `orders_budgets_send_to_approve` | Botão Novo/Editar na coluna Final, linha Documentos: documento e valores finais, sem decidir. Na aprovação como novo orçamento, vêm preenchidos e o anexo já conta (migration `20261276`) |

- Aprovado e Rejeitado são definitivos. Para corrigir um rejeitado, cria-se outro orçamento, e o anterior fica no histórico. [P]
- O valor final pode ser menor ou maior que o inicial, sempre com justificativa quando mudar. [P]
- Só rascunho pode ser editado ou excluído (exclusão lógica). [P]
- Mais de um orçamento pode ser aprovado na mesma OS, para complementos. [P]
- OS sem contrato só pode ter orçamento aprovado por `isAdminSuper`.
- Como na visita, não há bloqueio para um gestor aprovar um orçamento que ele mesmo enviou. [P]
- Cada envio e decisão grava usuário e data.

### Total da OS

Soma **somente os aprovados**: inicial, final, diferença em reais e em percentual (`(final - inicial) / inicial`). Os que estão em análise aparecem em linha separada, para não distorcer a diferença.

### Quem vê [P]

Quem tem permissão de ver orçamentos **e** é da empresa do orçamento, da empresa cliente do contrato, gestor do contrato ou `isAdminSuper`. Uma prestadora não vê o orçamento de outra. O rascunho só aparece para a empresa que o criou e para `isAdminSuper`.

## 6. Tela

Aba **Orçamentos** na tela da OS, visível para quem tem a permissão.

```
Aprovados     Inicial 10.000,00   Final 8.500,00   -1.500,00 (-15,0%)
Em análise    1 orçamento · 2.300,00                  [+ Novo orçamento]

┌ Reforma da bomba 2 · nº 154                          APROVADO ┐
│ Empresa X · 17/12/2026                                        │
│               Inicial      Final    Diferença                 │
│ Serviços     7.000,00   6.000,00    -1.000,00                 │
│ Materiais    3.000,00   2.500,00      -500,00                 │
│ Transporte       0,00       0,00         0,00                 │
│ Total       10.000,00   8.500,00    -1.500,00 (-15,0%)        │
│ Justificativa: desconto negociado                             │
│ Documentos: proposta.pdf · planilha.xlsx                      │
│ Enviado por A em 17/12 · Aprovado por B em 18/12              │
└───────────────────────────────────────────────────────────────┘
```

- O formulário mostra a empresa como texto, sem campo de escolha.
- Antes da aprovação, a coluna Final mostra "—".
- As ações aparecem conforme a situação e a permissão: Editar, Excluir, Enviar para análise, Aprovar, Rejeitar.
- O modal de aprovação mostra inicial e final lado a lado, com a diferença recalculada ao digitar.
- Sem internet, a aba informa que exige conexão.

## 7. Banco

Uma migration com `_DOWN`, aplicada manualmente.

- **`orders_budgets`**: `order_id`, `company_id`, `description`, `number`, `budget_date`, `expires_at`, `notes`, `status` (`draft`, `waiting`, `approved`, `rejected`), `initial_services/materials/vehicles/total`, `final_services/materials/vehicles/total` (nulos até aprovar), `decision_comments`, usuário e data de envio, decisão, criação, alteração e exclusão. Os totais são colunas geradas.
- **`orders_budgets_documents`**: `budget_id`, `title`, caminho, nome gravado, nome original, tamanho e autoria, com exclusão lógica.
- **Rota `orders_budgets`** em `cfg_routes`: ver, criar, editar e excluir, concedida nos perfis.
- **RLS e gatilhos** aplicam as regras da seção 5, inclusive empresa do criador, travas e autoria. O app não grava situação nem valor final diretamente.
- **Funções** `fn_order_budget_submit`, `fn_order_budget_approve` e `fn_order_budget_reject` fazem as passagens. Cada uma confere permissão e situação atual, travando a linha para evitar decisão dupla.

**Brecha anterior, corrigida na 20261256:** a aprovação confia na lista de gestores do contrato. Até essa migration, qualquer usuário logado gravava em `contracts_managers` e na empresa de `cfg_teams`, e líderes podiam se mover para equipe de outra empresa. Agora isso exige administrador (gestores: também quem tem editar na rota `contracts`).

## 8. Documentos

- Arquivos no R2, em `companies/<empresa>/orders/<OS>/budgets/<orçamento>/`.
- PDF, JPG, PNG, Word e Excel, até o limite atual de upload (25 MB por arquivo). [P]
- Incluir e excluir só no rascunho. A exclusão é lógica e o arquivo permanece armazenado.
- O worker `r2-files` passa a recusar exclusão e sobrescrita nesse caminho, como já faz com documentos de unidade. **Exige publicar o worker.**
- Limite conhecido: o worker permite a leitura a qualquer usuário autenticado que saiba o caminho. A RLS esconde o caminho, mas não protege o arquivo em si.

## 9. Aplicativo

- `services/orders/orderBudgetsService.ts`, exposto pelo `dataService` com o proxy padrão.
- `components/orders/OrderBudgetsSection.tsx`, com modais de formulário e de decisão, para não aumentar a `OrderRequestView`.
- Cálculo de diferença e totais em função pura, testada à parte.
- TanStack Query, chave `['order-budgets', orderId]`. Datas com `formatDateInBrazil` e exclusão com `ConfirmDeleteModal`.

## 10. Verificação

- Testes do cálculo (inicial zero em uma categoria, aumento, vários aprovados), do serviço e da aba por situação e permissão.
- Testes das recusas do worker.
- Roteiro SQL com transação desfeita no fim: criador sem empresa, alteração após envio, aprovação sem justificativa, aprovação por quem não é gestor, decisão dupla e leitura por outra prestadora.
- `npx tsc --noEmit && npm test && npm run lint:eslint`.
- Antes da migration, conferir no banco vivo as colunas usadas de `orders`, `contracts`, `contracts_managers` e `users`.

## 11. Entrega

Ordem: migration, worker, permissões nos perfis, app.
