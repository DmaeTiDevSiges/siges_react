-- Desfaz a 20261266_revert_financial_approval.sql.
-- Apaga o histórico de estornos guardado nas colunas ov_costs_reverted_*
-- (a auditoria em audits_logs continua com os registros).
-- Nenhuma view depende dessas colunas: a v_orders_visits não foi alterada.

DROP FUNCTION IF EXISTS public.fc_visit_costs_revert(bigint, text);

ALTER TABLE public.orders_visits DROP COLUMN IF EXISTS ov_costs_reverted_reason;
ALTER TABLE public.orders_visits DROP COLUMN IF EXISTS ov_costs_reverted_user_id;
ALTER TABLE public.orders_visits DROP COLUMN IF EXISTS ov_costs_reverted_at;
