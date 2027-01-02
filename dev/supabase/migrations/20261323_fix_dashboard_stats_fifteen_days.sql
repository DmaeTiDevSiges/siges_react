-- ==============================================================================
-- Migration: 20261323_fix_dashboard_stats_fifteen_days.sql
-- fn_orders_dashboard_stats: a coluna fifteenDays estava sem aspas, o Postgres a
-- gravava como "fifteendays" e a tela lia undefined. Efeito: a faixa "8-15 dias"
-- das SS's ficava sempre zerada e "Todas" contava a menos.
-- A definição ATUAL da função é lida do banco e só esse nome muda: o resto do corpo
-- e as permissões são preservados.
-- Aplicar manualmente no SQL Editor. Idempotente.
-- Reverter: 20261323_fix_dashboard_stats_fifteen_days_DOWN.sql
-- ==============================================================================
DO $mig$
DECLARE
    v_def text := pg_get_functiondef(
        'public.fn_orders_dashboard_stats(jsonb, jsonb, jsonb, boolean, date, date, boolean)'::regprocedure);
BEGIN
    IF v_def ~ 'AS "fifteenDays"' THEN
        RAISE NOTICE 'Já corrigida: nada a fazer.';
    ELSIF v_def ~* 'AS fifteendays\M' THEN
        EXECUTE regexp_replace(v_def, 'AS fifteendays\M', 'AS "fifteenDays"', 'i');
    ELSE
        RAISE EXCEPTION 'fn_orders_dashboard_stats diferente do esperado: nada foi alterado.';
    END IF;
END
$mig$;
