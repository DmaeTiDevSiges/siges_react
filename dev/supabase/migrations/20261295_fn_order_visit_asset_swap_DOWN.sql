-- Reverte a 20261295. O app novo depende da função: volte também a versão do app.
BEGIN;
DROP FUNCTION IF EXISTS public.fn_order_visit_asset_swap(bigint, bigint, boolean);
COMMIT;
