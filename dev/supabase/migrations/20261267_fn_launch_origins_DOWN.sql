-- Desfaz a 20261267. Aplicar só depois de voltar o app para a versão que lê as tabelas direto.
DROP FUNCTION IF EXISTS public.fn_launch_origins(bigint[]);
