# Exclusão de fornecedor de teste (script SQL de uso único)

## Intenção
Remover um fornecedor cadastrado para teste, as notas dele e os materiais dessas notas apropriados em ativos de visitas não arquivadas.

## Metas e limites
- O material de teste sai do ativo; os saldos ficam como se as notas nunca tivessem existido.
- Não mexe em visita arquivada, em notas de outros fornecedores nem no catálogo de materiais.
- Não muda o app, as permissões nem a regra de que nota finalizada é definitiva.
- Anti-meta: exclusão pela metade.

## Abordagens
| Abordagem | Troca |
|---|---|
| **A. Script SQL de uso único (escolhida)** | Simples, não deixa porta no app; cada limpeza é manual. |
| B. Função no banco com botão | Prévia na tela; mais caro e enfraquece a trava de forma permanente. |
| C. Remover pelo app e apagar o resto no banco | Trabalhoso; fácil esquecer lançamentos. |

## Entrega
Dois arquivos em `dev/supabase/scripts/`, rodados no SQL Editor, com o id do fornecedor informado no topo.

### 1. Conferência (somente leitura)
Lista notas (todos os status, inclusive as de ajuste), itens, ajustes, lançamentos afetados (visita, ativo, material, quantidade total e quantidade vinda do fornecedor), visitas com custos aprovados, anexos das notas e os bloqueios.

### 2. Exclusão (uma transação)
1. Trava os materiais envolvidos (`fn_stock_lock`) e revalida os bloqueios.
2. Para cada lançamento, apaga primeiro as apropriações (`..._lots`) dos itens do fornecedor. Depois apaga o lançamento, se não sobrar quantidade, ou reduz `amount` pelo que foi retirado. A ordem importa: o gatilho de devolução remove a apropriação mais recente, que pode não ser a de teste.
3. Apaga ajustes, itens e notas. O gatilho `trg_materials_invoices_lock_delete` é desligado e religado dentro da mesma transação.
4. Apaga o fornecedor (exclusão física).
5. Recalcula saldos, pendências e preço de catálogo (`fn_stock_sync`, `fn_stock_refresh`).

## Bloqueios (nada é excluído)
- Item do fornecedor apropriado em visita arquivada (`ov_is_filed`); as visitas são listadas.
- Ajuste ou cadeia de correção de preço que envolva também item de outro fornecedor.

## Efeitos esperados
- Visita com custos aprovados e não arquivada entra na limpeza, e o total dela muda.
- Lançamento com origem mista perde só a quantidade de teste.
- Pendências de outras visitas podem ser atendidas por saldo real no recálculo.
- Material sem outra nota mantém no catálogo o último preço; a conferência o lista para correção manual.
- Anexos no R2 e registros de auditoria permanecem.

## Cuidados
Rodar em horário sem uso e depois de um backup (`pg_dump` no VPS; o `npm run db:backup` aponta para um arquivo que não existe). Aparelhos offline com a visita aberta devem sincronizar antes.

## A cargo de quem implementar
Forma das consultas e um arquivo de teste no padrão `_TESTE.sql`, que termina em `ROLLBACK`. Conferir no banco vivo as colunas e os gatilhos antes de escrever.
