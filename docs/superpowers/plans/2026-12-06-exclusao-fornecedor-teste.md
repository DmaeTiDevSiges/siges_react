# Exclusão de fornecedor de teste — plano

**Spec:** docs/superpowers/specs/2026-12-06-exclusao-fornecedor-teste-design.md
**Arquivos:** `dev/supabase/scripts/excluir_fornecedor_{1_conferencia,2_exclusao,TESTE}.sql`

## Restrições
- Nada de mudança no app ou permanente no banco: a função fica em `pg_temp`.
- Bloqueio = exceção; nada é gravado.
- Execução manual no SQL Editor.

## Tarefas
- [x] Conferência: um único SELECT (seção, referência, detalhe), com os bloqueios primeiro.
- [x] Exclusão: `pg_temp.excluir_fornecedor(bigint) returns jsonb`, com ensaio por padrão (`v_confirmar = false` desfaz tudo e mostra o resumo).
- [x] Teste: mesma função + cenários (origem única, origem mista, bloqueio por arquivada, trava religada), terminando em ROLLBACK.
- [ ] Usuário: rodar TESTE, backup, conferência, ensaio, exclusão.

## Pontos de atenção
- Zerar o saldo dos itens antes de mexer nos lançamentos, para a baixa não reapropriar deles.
- Apagar as apropriações de teste antes de reduzir/apagar o lançamento.
- Lançamento misto em visita com custos aprovados mantém o valor unitário antigo (o banco não recalcula).
