-- Reverte a 20261225: remove a função. As colunas continuam numeric de propósito:
-- voltar a integer arredondaria saldos fracionados já gravados.
-- Publicar a versão anterior do app junto (a atual depende da função).
BEGIN;
DROP FUNCTION IF EXISTS public.fn_material_purchase_complete(bigint, integer, numeric, numeric);
NOTIFY pgrst, 'reload schema';
COMMIT;
