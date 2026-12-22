-- ============================================================================
-- Migration: 20261273_orders_budgets_dashboard_route.sql
-- Permissão da aba Orçamentos em Gestão (resumo de pendências e economia).
-- A aba só lê orders_budgets, então cada um vê os orçamentos que a RLS já libera.
-- Aplicar no SQL Editor; depois conceder "ver" aos perfis em Permissões.
-- Idempotente.
-- ============================================================================

BEGIN;

SELECT setval(
    pg_get_serial_sequence('public.cfg_routes', 'id'),
    GREATEST(
        (SELECT COALESCE(MAX(id), 1) FROM public.cfg_routes),
        (SELECT last_value FROM public.cfg_routes_id_seq)
    )
);

INSERT INTO public.cfg_routes (route_key, route_path, description, icon, parent_id, order_index, is_available)
VALUES ('orders_budgets_dashboard', '/orders_budgets_dashboard', 'Orçamentos (Gestão - aba Orçamentos)', 'request_quote',
        (SELECT id FROM public.cfg_routes WHERE route_key = 'orders'), 35, true)
ON CONFLICT (route_key) DO NOTHING;

COMMIT;

-- Conferência: SELECT route_key FROM public.cfg_routes WHERE route_key = 'orders_budgets_dashboard';  -- 1 linha
