-- ==============================================================================
-- Migration: 20261286_units_assets_tags_daily_availability.sql
-- Histórico diário das disponibilidades.
-- Desenho: docs/superpowers/specs/2026-12-26-historico-diario-disponibilidade-design.md
--
-- 1. logs_units_assets_tags_rates: guarda cada mudança do peso (asset_available_rate)
--    ou de exclusão de um ativo, para o passado não mudar quando o peso muda.
-- 2. fn_units_assets_tags_daily_availability: situação de cada ativo no fim de cada
--    dia do mês, reconstruída a partir dos informes (assets_available).
--
-- APLICAR ANTES de publicar a versão do app com o botão "Histórico".
-- Depois de aplicar: rodar o _TESTE e reiniciar o container rest.
-- Idempotente. Para voltar: arquivo _DOWN.
-- ==============================================================================

BEGIN;

-- 1) Versões do peso --------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.logs_units_assets_tags_rates (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    unit_asset_tag_id bigint NOT NULL REFERENCES public.cfg_units_assets_tags(id) ON DELETE CASCADE,
    valid_from timestamp without time zone NOT NULL DEFAULT timezone('America/Sao_Paulo', now()),
    asset_available_rate numeric,
    is_countable boolean NOT NULL
);
COMMENT ON TABLE public.logs_units_assets_tags_rates IS
    'Versões do peso (asset_available_rate) de cada ativo. is_countable = ativo não excluído. Gravada só por trigger.';

CREATE INDEX IF NOT EXISTS idx_logs_units_assets_tags_rates_node
    ON public.logs_units_assets_tags_rates (unit_asset_tag_id, valid_from DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_assets_available_node_reported
    ON public.assets_available (unit_asset_tag_id, reported_at DESC, id DESC);
-- Informes antigos, gravados antes do vínculo com o ativo.
CREATE INDEX IF NOT EXISTS idx_assets_available_unlinked_reported
    ON public.assets_available (unit_id, asset_tag_id, asset_tag_sub_id, reported_at DESC, id DESC)
    WHERE unit_asset_tag_id IS NULL;

ALTER TABLE public.logs_units_assets_tags_rates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.logs_units_assets_tags_rates FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.logs_units_assets_tags_rates TO authenticated;
DROP POLICY IF EXISTS "Rates history: view" ON public.logs_units_assets_tags_rates;
CREATE POLICY "Rates history: view" ON public.logs_units_assets_tags_rates
    FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.cfg_units_assets_tags n WHERE n.id = unit_asset_tag_id));

-- SECURITY DEFINER: quem edita o ativo não tem escrita direta nesta tabela.
CREATE OR REPLACE FUNCTION public.fn_log_units_assets_tags_rate()
RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF TG_OP = 'UPDATE'
       AND NEW.asset_available_rate IS NOT DISTINCT FROM OLD.asset_available_rate
       AND COALESCE(NEW.is_deleted, false) = COALESCE(OLD.is_deleted, false) THEN
        RETURN NULL;
    END IF;
    INSERT INTO public.logs_units_assets_tags_rates (unit_asset_tag_id, asset_available_rate, is_countable)
    VALUES (NEW.id, NEW.asset_available_rate, NEW.is_deleted IS NOT TRUE);
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_log_units_assets_tags_rate() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_log_units_assets_tags_rate ON public.cfg_units_assets_tags;
CREATE TRIGGER trg_log_units_assets_tags_rate
    AFTER INSERT OR UPDATE OF asset_available_rate, is_deleted ON public.cfg_units_assets_tags
    FOR EACH ROW EXECUTE FUNCTION public.fn_log_units_assets_tags_rate();

-- Carga inicial: o peso de hoje vira a primeira versão de cada ativo.
INSERT INTO public.logs_units_assets_tags_rates (unit_asset_tag_id, asset_available_rate, is_countable)
SELECT n.id, n.asset_available_rate, n.is_deleted IS NOT TRUE
FROM public.cfg_units_assets_tags n
WHERE NOT EXISTS (SELECT 1 FROM public.logs_units_assets_tags_rates r WHERE r.unit_asset_tag_id = n.id);

-- 2) Situação de cada ativo por dia -----------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_units_assets_tags_daily_availability(
    p_system_parent_id bigint,
    p_asset_tag_id bigint,
    p_month date
) RETURNS jsonb
    LANGUAGE plpgsql
    STABLE
    SECURITY INVOKER
    SET search_path TO 'public'
    AS $$
DECLARE
    v_now   timestamp := timezone('America/Sao_Paulo', now());
    v_first date := date_trunc('month', p_month)::date;
    v_last  date := LEAST((date_trunc('month', p_month) + interval '1 month - 1 day')::date, v_now::date);
    v_result jsonb;
BEGIN
    IF NOT public.fc_has_route_permission('dashboard_units_assets_tags', 'view') THEN
        RAISE EXCEPTION 'Sem permissão para ver o histórico de disponibilidade' USING ERRCODE = '42501';
    END IF;
    IF p_system_parent_id IS NULL OR p_asset_tag_id IS NULL OR p_month IS NULL THEN
        RAISE EXCEPTION 'Informe sistema, setor e mês' USING ERRCODE = '22023';
    END IF;

    WITH days AS (
        SELECT g::date AS day, LEAST(g + interval '1 day - 1 microsecond', v_now) AS ts
        FROM generate_series(v_first::timestamp, v_last::timestamp, interval '1 day') g
    ),
    nodes AS (
        SELECT n.id, n.unit_id, n.asset_tag_id, n.asset_tag_sub_id, u.description_full AS unit_description,
               u.unit_type_parent_id, s.description AS tag_sub_description,
               -- Informe antigo sem vínculo só é do ativo se a chave não se repetir.
               n.is_deleted IS NOT TRUE AND count(*) FILTER (WHERE n.is_deleted IS NOT TRUE)
                   OVER (PARTITION BY n.unit_id, n.asset_tag_sub_id) = 1 AS has_unique_key
        FROM public.cfg_units_assets_tags n
        JOIN public.units u ON u.id = n.unit_id
        LEFT JOIN public.cfg_assets_tags_subs s ON s.id = n.asset_tag_sub_id
        WHERE n.asset_tag_id = p_asset_tag_id
          AND u.system_parent_id = p_system_parent_id
          AND u.status_id = 3
          AND u.is_deleted IS NOT TRUE
    ),
    -- Só os informes do mês e, de antes dele, o último de cada ativo: o custo não
    -- cresce com os anos de histórico. is_available NULL com processing_id 3 é a
    -- cascata devolvendo o filho a "nunca informado": encerra a parada.
    before_month AS (
        SELECT n.id AS node_id, b.*, ps.since AS prior_since
        FROM nodes n
        CROSS JOIN LATERAL (
            SELECT x.* FROM (
                (
                    SELECT a.id, a.is_available, a.reported_at, a.comments, a.asset_unavailable_reason_id
                    FROM public.assets_available a
                    WHERE a.unit_asset_tag_id = n.id
                      AND (a.is_available IS NOT NULL OR a.processing_id = 3) AND a.is_deleted IS NOT TRUE
                      AND a.reported_at < v_first
                    ORDER BY a.reported_at DESC, a.id DESC LIMIT 1
                ) UNION ALL (
                    SELECT a.id, a.is_available, a.reported_at, a.comments, a.asset_unavailable_reason_id
                    FROM public.assets_available a
                    WHERE n.has_unique_key AND a.unit_asset_tag_id IS NULL AND a.unit_id = n.unit_id
                      AND a.asset_tag_id = n.asset_tag_id AND a.asset_tag_sub_id IS NOT DISTINCT FROM n.asset_tag_sub_id
                      AND (a.is_available IS NOT NULL OR a.processing_id = 3) AND a.is_deleted IS NOT TRUE
                      AND a.reported_at < v_first
                    ORDER BY a.reported_at DESC, a.id DESC LIMIT 1
                )
            ) x ORDER BY x.reported_at DESC, x.id DESC LIMIT 1
        ) b
        -- Parada que já vinha de antes: começa depois do último informe que não era "indisponível".
        LEFT JOIN LATERAL (
            SELECT x.reported_at, x.id FROM (
                (
                    SELECT a.id, a.is_available, a.reported_at, a.comments, a.asset_unavailable_reason_id
                    FROM public.assets_available a
                    WHERE a.unit_asset_tag_id = n.id
                      AND (a.is_available IS NOT NULL OR a.processing_id = 3) AND a.is_deleted IS NOT TRUE
                      AND a.reported_at < v_first AND a.is_available IS NOT FALSE
                    ORDER BY a.reported_at DESC, a.id DESC LIMIT 1
                ) UNION ALL (
                    SELECT a.id, a.is_available, a.reported_at, a.comments, a.asset_unavailable_reason_id
                    FROM public.assets_available a
                    WHERE n.has_unique_key AND a.unit_asset_tag_id IS NULL AND a.unit_id = n.unit_id
                      AND a.asset_tag_id = n.asset_tag_id AND a.asset_tag_sub_id IS NOT DISTINCT FROM n.asset_tag_sub_id
                      AND (a.is_available IS NOT NULL OR a.processing_id = 3) AND a.is_deleted IS NOT TRUE
                      AND a.reported_at < v_first AND a.is_available IS NOT FALSE
                    ORDER BY a.reported_at DESC, a.id DESC LIMIT 1
                )
            ) x ORDER BY x.reported_at DESC, x.id DESC LIMIT 1
        ) ok ON b.is_available = false
        LEFT JOIN LATERAL (
            SELECT min(x.reported_at) AS since FROM (
                SELECT a.id, a.is_available, a.reported_at, a.comments, a.asset_unavailable_reason_id
                FROM public.assets_available a
                WHERE a.unit_asset_tag_id = n.id
                  AND (a.is_available IS NOT NULL OR a.processing_id = 3) AND a.is_deleted IS NOT TRUE
                  AND a.reported_at < v_first AND a.is_available = false AND a.reported_at >= COALESCE(ok.reported_at, a.reported_at)
                UNION ALL
                SELECT a.id, a.is_available, a.reported_at, a.comments, a.asset_unavailable_reason_id
                FROM public.assets_available a
                WHERE n.has_unique_key AND a.unit_asset_tag_id IS NULL AND a.unit_id = n.unit_id
                  AND a.asset_tag_id = n.asset_tag_id AND a.asset_tag_sub_id IS NOT DISTINCT FROM n.asset_tag_sub_id
                  AND (a.is_available IS NOT NULL OR a.processing_id = 3) AND a.is_deleted IS NOT TRUE
                  AND a.reported_at < v_first AND a.is_available = false AND a.reported_at >= COALESCE(ok.reported_at, a.reported_at)
            ) x WHERE ok.id IS NULL OR (x.reported_at, x.id) > (ok.reported_at, ok.id)
        ) ps ON b.is_available = false
    ),
    reports AS (
        SELECT * FROM before_month
        UNION ALL
        SELECT n.id, x.*, NULL::timestamp
        FROM nodes n
        CROSS JOIN LATERAL (
            SELECT a.id, a.is_available, a.reported_at, a.comments, a.asset_unavailable_reason_id
            FROM public.assets_available a
            WHERE a.unit_asset_tag_id = n.id
              AND (a.is_available IS NOT NULL OR a.processing_id = 3) AND a.is_deleted IS NOT TRUE
              AND a.reported_at >= v_first AND a.reported_at < v_last + 1
            UNION ALL
            SELECT a.id, a.is_available, a.reported_at, a.comments, a.asset_unavailable_reason_id
            FROM public.assets_available a
            WHERE n.has_unique_key AND a.unit_asset_tag_id IS NULL AND a.unit_id = n.unit_id
              AND a.asset_tag_id = n.asset_tag_id AND a.asset_tag_sub_id IS NOT DISTINCT FROM n.asset_tag_sub_id
              AND (a.is_available IS NOT NULL OR a.processing_id = 3) AND a.is_deleted IS NOT TRUE
              AND a.reported_at >= v_first AND a.reported_at < v_last + 1
        ) x
    ),
    -- Cada informe vale até o próximo; "streak" numera os períodos entre paradas.
    report_ranges AS (
        SELECT r.*,
               lead(r.reported_at) OVER w AS next_at,
               count(*) FILTER (WHERE r.is_available IS NOT FALSE) OVER w AS streak
        FROM reports r
        WINDOW w AS (PARTITION BY r.node_id ORDER BY r.reported_at, r.id)
    ),
    states AS (
        SELECT rr.*,
               min(COALESCE(rr.prior_since, rr.reported_at)) FILTER (WHERE rr.is_available = false)
                   OVER (PARTITION BY rr.node_id, rr.streak) AS down_since
        FROM report_ranges rr
    ),
    rates AS (
        SELECT r.unit_asset_tag_id AS node_id, r.asset_available_rate, r.is_countable, r.valid_from,
               lead(r.valid_from) OVER w AS next_from,
               row_number() OVER w = 1 AS is_first
        FROM public.logs_units_assets_tags_rates r
        JOIN nodes n ON n.id = r.unit_asset_tag_id
        WINDOW w AS (PARTITION BY r.unit_asset_tag_id ORDER BY r.valid_from, r.id)
    ),
    daily AS (
        SELECT n.id AS node_id,
               jsonb_agg(jsonb_build_object(
                   'day', d.day,
                   'is_available', st.is_available,
                   'rate', COALESCE(rt.asset_available_rate, 0),
                   'is_countable', COALESCE(rt.is_countable, false),
                   'reported_at', CASE WHEN st.is_available IS NOT NULL THEN st.reported_at END,
                   'is_estimated', COALESCE(d.ts < rt.valid_from, true),
                   'since', CASE WHEN NOT st.is_available THEN st.down_since END,
                   'reason', CASE WHEN NOT st.is_available THEN ur.description END,
                   'comments', CASE WHEN st.is_available IS NOT NULL THEN st.comments END
               ) ORDER BY d.day) AS days
        FROM nodes n
        CROSS JOIN days d
        LEFT JOIN states st
          ON st.node_id = n.id AND st.reported_at <= d.ts AND (st.next_at IS NULL OR st.next_at > d.ts)
        LEFT JOIN rates rt
          ON rt.node_id = n.id
         AND (rt.valid_from <= d.ts OR rt.is_first)
         AND (rt.next_from IS NULL OR rt.next_from > d.ts)
        LEFT JOIN public.cfg_assets_unavailable_reasons ur
          ON ur.id = st.asset_unavailable_reason_id AND st.asset_unavailable_reason_id <> 0
        GROUP BY n.id
    )
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
               'id', n.id,
               'unit_id', n.unit_id,
               'unit_description', n.unit_description,
               'unit_type_parent_id', n.unit_type_parent_id,
               'tag_sub_description', n.tag_sub_description,
               'days', COALESCE(dl.days, '[]'::jsonb)
           ) ORDER BY n.unit_description, n.tag_sub_description, n.id), '[]'::jsonb)
    INTO v_result
    FROM nodes n
    LEFT JOIN daily dl ON dl.node_id = n.id;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_units_assets_tags_daily_availability(bigint, bigint, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_units_assets_tags_daily_availability(bigint, bigint, date) TO authenticated;

COMMIT;
