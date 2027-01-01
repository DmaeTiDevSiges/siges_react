-- ==============================================================================
-- Migration: 20261305_central_gestao.sql
-- Gestão > Central: rota de permissão e duas leituras. Plano: docs/PLANO_CENTRAL_GESTAO.md
--
-- 1. Rota 'dashboard_central' (permissão para quando a tela for liberada aos perfis).
-- 2. fn_central_orders_overdue: OS 3/4/5 autorizadas há mais de p_days dias. A data
--    é a do último registro de situação 3 em orders_statuses_logs (a mesma do
--    Cronograma); sem registro, status_at só se a OS ainda está na 3.
-- 3. fn_central_assets_unavailable: posições indisponíveis agora, com o começo da
--    parada (o last_reported_at é só a última leitura). Mesma regra da 20261286.
--
-- Depende de: 20260925 (log de situações) e 20261286 (índices de assets_available).
-- Só leitura, SECURITY INVOKER: vale o escopo de quem consulta.
-- Aplicar manualmente no SQL Editor. Idempotente. Para voltar: arquivo _DOWN.
-- Depois: rodar o _TESTE e reiniciar o container rest. Por enquanto o app mostra a
-- Central só ao admin super, mesmo que o perfil tenha a permissão da rota.
-- ==============================================================================

BEGIN;

-- 1) Rota ---------------------------------------------------------------------------
SELECT setval(
    pg_get_serial_sequence('public.cfg_routes', 'id'),
    GREATEST(
        (SELECT COALESCE(MAX(id), 1) FROM public.cfg_routes),
        (SELECT last_value FROM public.cfg_routes_id_seq)
    )
);

INSERT INTO public.cfg_routes (route_key, route_path, description, icon, parent_id, order_index, is_available)
VALUES (
    'dashboard_central',
    '/dashboard_central',
    'Central de Gestão (Gestão - aba Central)',
    'space_dashboard',
    (SELECT id FROM public.cfg_routes WHERE route_key = 'orders'),
    1,
    true
)
ON CONFLICT (route_key) DO NOTHING;

-- 2) OS atrasadas --------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_central_orders_overdue(p_days integer, p_limit integer DEFAULT 20)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_today  date := timezone('America/Sao_Paulo', now())::date;
    v_result jsonb;
BEGIN
    IF NOT public.fc_has_route_permission('dashboard_orders', 'view') THEN
        RAISE EXCEPTION 'Sem permissão para ver as OS' USING ERRCODE = '42501';
    END IF;
    IF p_days IS NULL OR p_days < 0 THEN
        RAISE EXCEPTION 'Informe o limite de dias' USING ERRCODE = '22023';
    END IF;

    WITH dated AS MATERIALIZED (
        SELECT o.id, o.order_mask, o.unit_description, o.requested_services, o.priority_code,
               COALESCE(l.authorized_at, CASE WHEN o.status_id = 3 THEN o.status_at END) AS authorized_at
          FROM public.v_orders o
          LEFT JOIN LATERAL (
              SELECT COALESCE(g.order_status_at, g.created_date) AS authorized_at
                FROM public.orders_statuses_logs g
               WHERE g.order_id = o.id AND g.order_status_id = 3
               ORDER BY g.id DESC
               LIMIT 1
          ) l ON true
         WHERE o.status_id IN (3, 4, 5)
           AND o.parent_id IS NOT NULL
    ),
    late AS MATERIALIZED (
        SELECT d.*, v_today - d.authorized_at::date AS days,
               CASE upper(btrim(d.priority_code)) WHEN 'AT' THEN 0 WHEN 'MD' THEN 1 WHEN 'BX' THEN 2 ELSE 3 END AS rank
          FROM dated d
         WHERE v_today - d.authorized_at::date > p_days
    ),
    top AS (
        SELECT * FROM late ORDER BY days DESC, rank, id LIMIT GREATEST(COALESCE(p_limit, 20), 0)
    )
    SELECT jsonb_build_object(
        'total',         (SELECT count(*) FROM late),
        'high_priority', (SELECT count(*) FROM late WHERE rank = 0),
        'without_date',  (SELECT count(*) FROM dated WHERE authorized_at IS NULL),
        'items', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                       'id', t.id, 'mask', t.order_mask, 'unit', t.unit_description,
                       'services', t.requested_services, 'priority_code', t.priority_code,
                       'authorized_at', t.authorized_at, 'days', t.days) ORDER BY t.days DESC, t.rank, t.id)
              FROM top t), '[]'::jsonb)
    ) INTO v_result;
    RETURN v_result;
END;
$$;

-- 3) Ativos indisponíveis ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_central_assets_unavailable(p_limit integer DEFAULT 20)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_today  date := timezone('America/Sao_Paulo', now())::date;
    v_result jsonb;
BEGIN
    IF NOT public.fc_has_route_permission('dashboard_units_assets_tags', 'view') THEN
        RAISE EXCEPTION 'Sem permissão para ver a disponibilidade' USING ERRCODE = '42501';
    END IF;

    WITH stopped AS MATERIALIZED (
        -- Mesmo recorte do painel Disponibilidade: unidade em operação e posição ativa.
        SELECT n.id, n.unit_id, n.asset_tag_id, n.asset_tag_sub_id, n.last_reported_at,
               n.asset_tag_tag_sub_description AS position_full, u.description_full AS unit,
               t.description AS tag, s.description AS sub, r.description AS reason,
               NOT EXISTS (
                   SELECT 1 FROM public.cfg_units_assets_tags d
                    WHERE d.id <> n.id AND d.unit_id = n.unit_id AND d.is_deleted IS NOT TRUE
                      AND d.asset_tag_id = n.asset_tag_id
                      AND d.asset_tag_sub_id IS NOT DISTINCT FROM n.asset_tag_sub_id) AS has_unique_key
          FROM public.cfg_units_assets_tags n
          JOIN public.units u ON u.id = n.unit_id
          LEFT JOIN public.cfg_assets_tags t ON t.id = n.asset_tag_id
          LEFT JOIN public.cfg_assets_tags_subs s ON s.id = n.asset_tag_sub_id
          LEFT JOIN public.cfg_assets_unavailable_reasons r ON r.id = n.last_asset_unavailable_reason_id
         WHERE n.last_is_available = false
           AND n.is_deleted IS NOT TRUE
           AND n.is_active IS NOT FALSE
           AND u.status_id = 3
           AND u.is_deleted IS NOT TRUE
    ),
    since AS MATERIALIZED (
        SELECT p.id, COALESCE(f.since, p.last_reported_at) AS since
          FROM stopped p
          -- Último informe que não era "indisponível" (processing 3 sem valor = zerado pela cascata).
          LEFT JOIN LATERAL (
              SELECT x.reported_at, x.id FROM (
                  (SELECT a.reported_at, a.id FROM public.assets_available a
                    WHERE a.unit_asset_tag_id = p.id AND a.is_deleted IS NOT TRUE AND a.reported_at IS NOT NULL
                      AND (a.is_available = true OR (a.is_available IS NULL AND a.processing_id = 3))
                    ORDER BY a.reported_at DESC, a.id DESC LIMIT 1)
                  UNION ALL
                  (SELECT a.reported_at, a.id FROM public.assets_available a
                    WHERE p.has_unique_key AND a.unit_asset_tag_id IS NULL AND a.unit_id = p.unit_id
                      AND a.asset_tag_id = p.asset_tag_id AND a.asset_tag_sub_id IS NOT DISTINCT FROM p.asset_tag_sub_id
                      AND a.is_deleted IS NOT TRUE AND a.reported_at IS NOT NULL
                      AND (a.is_available = true OR (a.is_available IS NULL AND a.processing_id = 3))
                    ORDER BY a.reported_at DESC, a.id DESC LIMIT 1)
              ) x ORDER BY x.reported_at DESC, x.id DESC LIMIT 1
          ) ok ON true
          LEFT JOIN LATERAL (
              SELECT min(x.reported_at) AS since FROM (
                  SELECT a.reported_at FROM public.assets_available a
                   WHERE a.unit_asset_tag_id = p.id AND a.is_deleted IS NOT TRUE AND a.is_available = false
                     AND (ok.id IS NULL OR (a.reported_at, a.id) > (ok.reported_at, ok.id))
                  UNION ALL
                  SELECT a.reported_at FROM public.assets_available a
                   WHERE p.has_unique_key AND a.unit_asset_tag_id IS NULL AND a.unit_id = p.unit_id
                     AND a.asset_tag_id = p.asset_tag_id AND a.asset_tag_sub_id IS NOT DISTINCT FROM p.asset_tag_sub_id
                     AND a.is_deleted IS NOT TRUE AND a.is_available = false
                     AND (ok.id IS NULL OR (a.reported_at, a.id) > (ok.reported_at, ok.id))
              ) x
          ) f ON true
    ),
    top AS (
        SELECT p.*, s.since AS stopped_since FROM stopped p JOIN since s ON s.id = p.id
         ORDER BY s.since ASC NULLS LAST, p.id LIMIT GREATEST(COALESCE(p_limit, 20), 0)
    )
    SELECT jsonb_build_object(
        'total', (SELECT count(*) FROM stopped),
        'items', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                       'id', t.id,
                       'position', COALESCE(NULLIF(btrim(t.position_full), ''), concat_ws(' ', t.tag, t.sub)),
                       'unit', t.unit, 'reason', t.reason, 'since', t.stopped_since,
                       'days', GREATEST(v_today - t.stopped_since::date, 0)) ORDER BY t.stopped_since ASC NULLS LAST, t.id)
              FROM top t), '[]'::jsonb)
    ) INTO v_result;
    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_central_orders_overdue(integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_central_assets_unavailable(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_central_orders_overdue(integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.fn_central_assets_unavailable(integer) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
