-- ==============================================================================
-- Migration: 20261262_dashboard_summary_custos_por_causa.sql
-- Gestão > Visitas: o resumo passa a trazer "causes" [{label, value}] — total
-- das visitas selecionadas agrupado pela causa da OS (o_cause_reason_description),
-- para o card "Custos por Causa". Demais campos iguais à 20261247.
-- Aplicar manualmente no SQL Editor. Idempotente. Sem a migration o app mostra
-- o card vazio ("Sem dados no período").
-- Depois de aplicar: reiniciar o serviço rest no Easypanel.
-- Reverter: reaplicar 20261247_dashboard_summary_todos_apropria_tudo.sql
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fn_orders_visits_dashboard_summary(
    p_filters   jsonb   DEFAULT '{}'::jsonb,
    p_start     text    DEFAULT NULL,
    p_end       text    DEFAULT NULL,
    p_search    text    DEFAULT NULL,
    p_selection text[]  DEFAULT NULL,
    p_is_all    boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_today    date := (timezone('America/Sao_Paulo', now()))::date;
    v_start    timestamp;
    v_end      timestamp;
    v_search   text := NULLIF(btrim(COALESCE(p_search, '')), '');
    v_sel      text[] := COALESCE(p_selection, '{}'::text[]);
    v_stage_ids int[];
    v_cp       boolean;
    v_cr       boolean;
    v_cw       boolean;
    v_approved boolean;
    v_result   jsonb;
BEGIN
    -- Mesmo formato do app: 'AAAA-MM-DD' (início 00:00:00, fim 23:59:59) ou já com hora.
    v_start := CASE
        WHEN NULLIF(p_start, '') IS NULL THEN date_trunc('month', v_today)::timestamp
        WHEN p_start ~ '[T ]' THEN replace(p_start, 'T', ' ')::timestamp
        ELSE (p_start || ' 00:00:00')::timestamp END;
    v_end := CASE
        WHEN NULLIF(p_end, '') IS NULL THEN ((date_trunc('month', v_today) + INTERVAL '1 month')::date - 1 || ' 23:59:59')::timestamp
        WHEN p_end ~ '[T ]' THEN replace(p_end, 'T', ' ')::timestamp
        ELSE (p_end || ' 23:59:59')::timestamp END;

    v_stage_ids := ARRAY(SELECT s::int FROM unnest(v_sel) s WHERE s ~ '^[0-9]+$');
    v_cp := 'costs-pending'  = ANY (v_sel);
    v_cr := 'costs-rejected' = ANY (v_sel);
    v_cw := 'costs-waiting'  = ANY (v_sel);
    v_approved := '5' = ANY (v_sel);

    WITH f AS MATERIALIZED (
        SELECT
            public.fn_orders_dashboard_filter_ids(p_filters, 'contractId')        AS contract_ids,
            public.fn_orders_dashboard_filter_ids(p_filters, 'systemParentId')    AS system_parent_ids,
            public.fn_orders_dashboard_filter_ids(p_filters, 'systemId')          AS system_ids,
            public.fn_orders_dashboard_filter_ids(p_filters, 'unitTypeParentId')  AS unit_type_parent_ids,
            public.fn_orders_dashboard_filter_ids(p_filters, 'unitId')            AS unit_ids,
            public.fn_orders_dashboard_filter_ids(p_filters, 'orderObjectId')     AS object_ids,
            public.fn_orders_dashboard_filter_ids(p_filters, 'orderTypeId')       AS type_ids,
            public.fn_orders_dashboard_filter_ids(p_filters, 'orderTypeSubId')    AS type_sub_ids,
            public.fn_orders_dashboard_filter_ids(p_filters, 'assetTagId')        AS asset_tag_ids,
            public.fn_orders_dashboard_filter_ids(p_filters, 'assetTagSubId')     AS asset_tag_sub_ids,
            public.fn_orders_dashboard_filter_ids(p_filters, 'causeReasonId')     AS cause_reason_ids,
            public.fn_orders_dashboard_filter_ids(p_filters, 'orderPlanId')       AS plan_ids,
            public.fn_orders_dashboard_filter_ids(p_filters, 'orderTeamId')       AS order_team_ids,
            public.fn_orders_dashboard_filter_ids(p_filters, 'responsibleTeamId') AS responsible_team_ids,
            public.fn_orders_dashboard_filter_ids(p_filters, 'providerCompanyId') AS provider_company_ids
    ),
    base AS MATERIALIZED (
        SELECT o.id,
               CASE WHEN o.ov_processing_id = 5 AND COALESCE(o.ov_is_filed, false) THEN 6 ELSE o.ov_processing_id END AS proc,
               o.ov_costs_status                       AS costs,
               COALESCE(o.ov_total_value, 0)::numeric  AS total,
               o.o_plan_description                    AS plan_label,
               o.o_unit_description                    AS unit_label,
               o.o_cause_reason_description            AS cause_label,
               o.ov_started_at
          FROM public.v_orders_visits o
          CROSS JOIN f
         WHERE (o.ov_started_at >= v_start OR (o.ov_started_at IS NULL AND o.o_requested_at >= v_start))
           AND (o.ov_started_at <= v_end   OR (o.ov_started_at IS NULL AND o.o_requested_at <= v_end))
           AND (f.contract_ids         IS NULL OR o.o_contract_id         = ANY (f.contract_ids))
           AND (f.system_parent_ids    IS NULL OR o.o_system_parent_id    = ANY (f.system_parent_ids))
           AND (f.system_ids           IS NULL OR o.o_system_id           = ANY (f.system_ids))
           AND (f.unit_type_parent_ids IS NULL OR o.o_unit_type_parent_id = ANY (f.unit_type_parent_ids))
           AND (f.unit_ids             IS NULL OR o.o_unit_id             = ANY (f.unit_ids))
           AND (f.object_ids           IS NULL OR o.o_object_id           = ANY (f.object_ids))
           AND (f.type_ids             IS NULL OR o.o_type_id             = ANY (f.type_ids))
           AND (f.type_sub_ids         IS NULL OR o.o_type_sub_id         = ANY (f.type_sub_ids))
           AND (f.asset_tag_ids        IS NULL OR o.o_asset_tag_id        = ANY (f.asset_tag_ids))
           AND (f.asset_tag_sub_ids    IS NULL OR o.o_asset_tag_sub_id    = ANY (f.asset_tag_sub_ids))
           AND (f.cause_reason_ids     IS NULL OR o.o_cause_reason_id     = ANY (f.cause_reason_ids))
           AND (f.plan_ids             IS NULL OR o.o_plan_id             = ANY (f.plan_ids))
           AND (f.order_team_ids       IS NULL OR o.o_team_id             = ANY (f.order_team_ids))
           AND (f.responsible_team_ids IS NULL OR o.o_team_id             = ANY (f.responsible_team_ids))
           AND (f.provider_company_ids IS NULL OR o.o_provider_company_id = ANY (f.provider_company_ids))
           AND (v_search IS NULL
                OR o.ov_mask                   ILIKE '%' || v_search || '%'
                OR o.o_unit_description        ILIKE '%' || v_search || '%'
                OR o.client_name               ILIKE '%' || v_search || '%'
                OR o.o_mask                    ILIKE '%' || v_search || '%'
                OR o.ov_team_leader_name_short ILIKE '%' || v_search || '%')
    ),
    sel AS MATERIALIZED (
        SELECT b.*
          FROM base b
         WHERE p_is_all
            OR b.proc = ANY (v_stage_ids)
            OR (v_cp AND b.proc = 5 AND (b.costs IS NULL OR b.costs = 'pending'))
            OR (v_cw AND b.proc = 5 AND b.costs = 'waiting')
            OR (v_cr AND b.proc = 5 AND b.costs = 'rejected')
    ),
    appr AS (
        SELECT s.id
          FROM sel s
         WHERE CASE
                   WHEN p_is_all THEN true
                   WHEN v_approved THEN s.costs = 'approved'
                   WHEN v_cp OR v_cw THEN (v_cp AND (s.costs IS NULL OR s.costs = 'pending'))
                                       OR (v_cw AND s.costs = 'waiting')
                   WHEN v_cr       THEN s.costs = 'rejected'
                   ELSE true
               END
    )
    SELECT jsonb_build_object(
        'all', (SELECT jsonb_build_object('count', count(*), 'total', COALESCE(sum(total), 0)) FROM base),
        'stages', COALESCE((
            SELECT jsonb_object_agg(proc::text, jsonb_build_object(
                       'count', cnt,
                       'total', tot))
              FROM (SELECT proc,
                           count(*) AS cnt,
                           COALESCE(sum(total) FILTER (WHERE proc <> 5 OR costs = 'approved'), 0) AS tot
                      FROM base WHERE proc IS NOT NULL GROUP BY proc) st
        ), '{}'::jsonb),
        'costsRejected', (SELECT jsonb_build_object('count', count(*), 'total', COALESCE(sum(total), 0))
                            FROM base WHERE proc = 5 AND costs = 'rejected'),
        'costsPending',  (SELECT jsonb_build_object('count', count(*), 'total', COALESCE(sum(total), 0))
                            FROM base WHERE proc = 5 AND (costs IS NULL OR costs = 'pending')),
        'costsWaiting',  (SELECT jsonb_build_object('count', count(*), 'total', COALESCE(sum(total), 0))
                            FROM base WHERE proc = 5 AND costs = 'waiting'),
        'selection', (SELECT jsonb_build_object('count', count(*)) FROM sel),
        'composition', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('label', label, 'value', value) ORDER BY value DESC, label)
              FROM (SELECT COALESCE(NULLIF(plan_label, ''), 'Sem Plano') AS label, sum(total) AS value
                      FROM sel GROUP BY 1) c
        ), '[]'::jsonb),
        'trend', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('day', day, 'count', cnt) ORDER BY day)
              FROM (SELECT ov_started_at::date AS day, count(*) AS cnt
                      FROM sel WHERE ov_started_at IS NOT NULL
                     GROUP BY 1 ORDER BY 1 DESC LIMIT 10) t
        ), '[]'::jsonb),
        'units', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('label', label, 'value', value) ORDER BY value DESC, label)
              FROM (SELECT COALESCE(NULLIF(unit_label, ''), 'Sem Unidade') AS label, sum(total) AS value
                      FROM sel GROUP BY 1) u
        ), '[]'::jsonb),
        'causes', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('label', label, 'value', value) ORDER BY value DESC, label)
              FROM (SELECT COALESCE(NULLIF(cause_label, ''), 'Sem Causa') AS label, sum(total) AS value
                      FROM sel GROUP BY 1) ca
        ), '[]'::jsonb),
        'appropriationIds', COALESCE((SELECT jsonb_agg(id ORDER BY id) FROM appr), '[]'::jsonb)
    )
      INTO v_result;

    RETURN v_result;
END;
$$;

COMMENT ON FUNCTION public.fn_orders_visits_dashboard_summary(jsonb, text, text, text, text[], boolean) IS
    'Gestão > Visitas: contadores, totais, gráficos e ids de apropriação sobre v_orders_visits (período/filtros/busca/seleção de etapas).';

REVOKE ALL ON FUNCTION public.fn_orders_visits_dashboard_summary(jsonb, text, text, text, text[], boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_orders_visits_dashboard_summary(jsonb, text, text, text, text[], boolean) TO authenticated, service_role;

COMMIT;

-- Teste (logado / role authenticated):
--   SELECT public.fn_orders_visits_dashboard_summary('{}', '2026-11-01', '2026-11-30', NULL, NULL, true);
--   SELECT public.fn_orders_visits_dashboard_summary('{"contractId":["1"]}', '2026-11-01', '2026-11-30', 'EBAP', ARRAY['5','costs-waiting'], false);
