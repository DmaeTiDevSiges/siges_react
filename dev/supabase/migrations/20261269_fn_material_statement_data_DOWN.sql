-- Desfaz a 20261269. Aplicar só depois de voltar o app para a versão sem getMaterialStatementData.
DROP FUNCTION IF EXISTS public.fn_material_statement_data(bigint);
