-- ============================================================================
-- Reverte a 20261300_orders_budgets_cancel.sql
-- ATENÇÃO: os cancelados voltam para rejeitado e perdem quem cancelou, quando e
-- a observação. O app publicado precisa voltar antes. Reiniciar o container rest.
-- ============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.fn_order_budget_cancel(bigint, text);

ALTER TABLE public.orders_budgets DROP CONSTRAINT IF EXISTS orders_budgets_cancelled_check;
UPDATE public.orders_budgets SET status = 'rejected' WHERE status = 'cancelled';
ALTER TABLE public.orders_budgets DROP CONSTRAINT IF EXISTS orders_budgets_status_check;
ALTER TABLE public.orders_budgets ADD CONSTRAINT orders_budgets_status_check
    CHECK (status IN ('draft', 'waiting', 'approved', 'rejected'));
ALTER TABLE public.orders_budgets
    DROP COLUMN IF EXISTS cancelled_at,
    DROP COLUMN IF EXISTS cancelled_user_id,
    DROP COLUMN IF EXISTS cancel_comments;

NOTIFY pgrst, 'reload schema';

COMMIT;
