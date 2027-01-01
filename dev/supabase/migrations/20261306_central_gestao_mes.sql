-- ==============================================================================
-- Migration: 20261306_central_gestao_mes.sql
-- Gestão > Central: números do mês e das semanas. Plano: docs/PLANO_CENTRAL_GESTAO.md
--
-- 1. fn_central_orders_month: OS em aberto; concluídas e prazo médio (autorização →
--    conclusão) do mês até hoje e do MESMO período do mês anterior; abertas x
--    concluídas nas últimas 6 semanas (segunda a domingo).
-- 2. fn_central_availability_month: disponibilidade média do mês até hoje e do mesmo
--    período do mês anterior. Mesma conta do Histórico (20261286): peso dos disponíveis
--    por unidade e setor no fim de cada dia; depois média das unidades e dos dias.
--
-- Depende de: 20261286 (pesos e índices) e 20261305 (Central).
-- Só leitura, SECURITY INVOKER: vale o escopo de quem consulta.
-- Aplicar manualmente no SQL Editor. Idempotente. Para voltar: arquivo _DOWN.
-- Depois: rodar o _TESTE e reiniciar o container rest.
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fn_central_orders_month()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_today      date := timezone('America/Sao_Paulo', now())::date;
    v_first      date := date_trunc('month', v_today)::date;
    v_prev_first date := (v_first - interval '1 month')::date;
    -- Mesmo dia do mês anterior, sem passar do fim dele (31/12 → 30/11).
    v_prev_last  date := LEAST(v_prev_first + (v_today - v_first), v_first - 1);
    v_week_first date := date_trunc('week', v_today)::date - 35;
    v_result     jsonb;
BEGIN
    IF NOT public.fc_has_route_permission('dashboard_orders', 'view') THEN
        RAISE EXCEPTION 'Sem permissão para ver as OS' USING ERRCODE = '42501';
    END IF;

    WITH os AS MATERIALIZED (
        -- OS concluída: status_at é o momento da conclusão.
        SELECT o.id, o.status_id,
               CASE WHEN o.status_id = 8 THEN o.status_at::date END AS done_on,
               CASE WHEN o.status_id = 8 THEN o.status_at END AS done_at,
               COALESCE(b.created_at, o.requested_at)::date AS opened_on
          FROM public.v_orders o
          JOIN public.orders b ON b.id = o.id
         WHERE o.parent_id IS NOT NULL
    ),
    done AS MATERIALIZED (
        SELECT d.done_on >= v_first AS is_current,
               EXTRACT(epoch FROM d.done_at - l.authorized_at) / 86400 AS lead_days
          FROM os d
          LEFT JOIN LATERAL (
              SELECT COALESCE(g.order_status_at, g.created_date) AS authorized_at
                FROM public.orders_statuses_logs g
               WHERE g.order_id = d.id AND g.order_status_id = 3
               ORDER BY g.id DESC
               LIMIT 1
          ) l ON l.authorized_at <= d.done_at
         WHERE d.done_on BETWEEN v_first AND v_today
            OR d.done_on BETWEEN v_prev_first AND v_prev_last
    )
    SELECT jsonb_build_object(
        'open',      (SELECT count(*) FROM os WHERE status_id NOT IN (7, 8)),
        'done',      (SELECT count(*) FROM done WHERE is_current),
        'done_prev', (SELECT count(*) FROM done WHERE NOT is_current),
        'lead',      (SELECT round(avg(lead_days), 2) FROM done WHERE is_current),
        'lead_prev', (SELECT round(avg(lead_days), 2) FROM done WHERE NOT is_current),
        'weeks', (
            SELECT jsonb_agg(jsonb_build_object(
                       'start', w.start,
                       'opened', (SELECT count(*) FROM os WHERE status_id <> 7 AND opened_on BETWEEN w.start AND w.start + 6),
                       'done',   (SELECT count(*) FROM os WHERE done_on BETWEEN w.start AND w.start + 6)) ORDER BY w.start)
              FROM (SELECT v_week_first + 7 * n AS start FROM generate_series(0, 5) n) w)
    ) INTO v_result;
    RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_central_availability_month()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_now        timestamp := timezone('America/Sao_Paulo', now());
    v_today      date := v_now::date;
    v_first      date := date_trunc('month', v_today)::date;
    v_prev_first date := (v_first - interval '1 month')::date;
    v_prev_last  date := LEAST(v_prev_first + (v_today - v_first), v_first - 1);
    v_result     jsonb;
BEGIN
    IF NOT public.fc_has_route_permission('dashboard_units_assets_tags', 'view') THEN
        RAISE EXCEPTION 'Sem permissão para ver a disponibilidade' USING ERRCODE = '42501';
    END IF;

    WITH days AS (
        SELECT g::date AS day, g >= v_first AS is_current, LEAST(g + interval '1 day - 1 microsecond', v_now) AS ts
          FROM generate_series(v_prev_first::timestamp, v_today::timestamp, interval '1 day') g
         WHERE g >= v_first OR g <= v_prev_last
    ),
    nodes AS MATERIALIZED (
        SELECT n.id, n.unit_id, n.asset_tag_id, n.asset_tag_sub_id,
               -- Informe antigo sem vínculo só é do ativo se a chave não se repetir.
               n.is_deleted IS NOT TRUE AND count(*) FILTER (WHERE n.is_deleted IS NOT TRUE)
                   OVER (PARTITION BY n.unit_id, n.asset_tag_id, n.asset_tag_sub_id) = 1
               AND EXISTS (SELECT 1 FROM public.assets_available a
                            WHERE a.unit_asset_tag_id IS NULL AND a.unit_id = n.unit_id
                              AND a.asset_tag_id = n.asset_tag_id
                              AND a.asset_tag_sub_id IS NOT DISTINCT FROM n.asset_tag_sub_id) AS uses_unlinked
          FROM public.cfg_units_assets_tags n
          JOIN public.units u ON u.id = n.unit_id
         WHERE u.status_id = 3 AND u.is_deleted IS NOT TRUE
    ),
    states AS (
        SELECT d.day, d.is_current, n.unit_id, n.asset_tag_id, st.is_available,
               COALESCE(rt.asset_available_rate, 0) AS rate
          FROM nodes n
          CROSS JOIN days d
          JOIN LATERAL (
              -- Peso da época; antes da primeira versão, vale a primeira.
              SELECT r.asset_available_rate, r.is_countable
                FROM public.logs_units_assets_tags_rates r
               WHERE r.unit_asset_tag_id = n.id
               ORDER BY r.valid_from <= d.ts DESC,
                        CASE WHEN r.valid_from <= d.ts THEN r.valid_from END DESC,
                        CASE WHEN r.valid_from <= d.ts THEN r.id END DESC,
                        r.valid_from, r.id
               LIMIT 1
          ) rt ON rt.is_countable
          LEFT JOIN LATERAL (
              SELECT x.is_available FROM (
                  (SELECT a.id, a.reported_at, a.is_available FROM public.assets_available a
                    WHERE a.unit_asset_tag_id = n.id AND a.is_deleted IS NOT TRUE AND a.reported_at <= d.ts
                      AND (a.is_available IS NOT NULL OR a.processing_id = 3)
                    ORDER BY a.reported_at DESC, a.id DESC LIMIT 1)
                  UNION ALL
                  (SELECT a.id, a.reported_at, a.is_available FROM public.assets_available a
                    WHERE n.uses_unlinked AND a.unit_asset_tag_id IS NULL AND a.unit_id = n.unit_id
                      AND a.asset_tag_id = n.asset_tag_id AND a.asset_tag_sub_id IS NOT DISTINCT FROM n.asset_tag_sub_id
                      AND a.is_deleted IS NOT TRUE AND a.reported_at <= d.ts
                      AND (a.is_available IS NOT NULL OR a.processing_id = 3)
                    ORDER BY a.reported_at DESC, a.id DESC LIMIT 1)
              ) x ORDER BY x.reported_at DESC, x.id DESC LIMIT 1
          ) st ON true
    ),
    -- Unidade sem nenhum informe até o dia fica fora da média.
    sectors AS (
        SELECT day, is_current,
               COALESCE(LEAST(100, 100 * sum(rate) * COALESCE(sum(rate) FILTER (WHERE is_available), 0)
                   / NULLIF(sum(rate) FILTER (WHERE is_available IS NOT NULL), 0)), 0) AS pct
          FROM states
         GROUP BY day, is_current, unit_id, asset_tag_id
        HAVING bool_or(is_available IS NOT NULL)
    ),
    daily AS (SELECT day, is_current, avg(pct) AS pct FROM sectors GROUP BY day, is_current)
    SELECT jsonb_build_object(
        'current',  round((avg(pct) FILTER (WHERE is_current))::numeric, 1),
        'previous', round((avg(pct) FILTER (WHERE NOT is_current))::numeric, 1))
      INTO v_result FROM daily;
    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_central_orders_month() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_central_availability_month() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_central_orders_month() TO authenticated;
GRANT EXECUTE ON FUNCTION public.fn_central_availability_month() TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
