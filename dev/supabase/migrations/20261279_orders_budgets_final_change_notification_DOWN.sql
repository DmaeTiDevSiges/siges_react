-- Reverte a 20261279_orders_budgets_final_change_notification.sql (notificações enviadas continuam).
BEGIN;
DROP FUNCTION IF EXISTS public.fn_order_budget_notify_final_change(bigint);
ALTER TABLE public.orders_budgets DROP COLUMN IF EXISTS final_notified_at;
ALTER TABLE public.orders_budgets DROP COLUMN IF EXISTS final_notified_user_id;
NOTIFY pgrst, 'reload schema';
COMMIT;
