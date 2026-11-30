-- ==============================================================================
-- Migration: 20261207_offline_unit_availability.sql
-- Informe de disponibilidade sem internet.
-- Plano: docs/PLANO_DISPONIBILIDADE_OFFLINE.md
--
-- 1. assets_available.offline_uuid (reenviar não duplica), is_offline e
--    offline_applied.
-- 2. assets_available_offline: envolve a função atual, que
--    NÃO é alterada.
--      · created_at = hora de chegada no servidor; reported_at = hora do aparelho
--        (nunca no futuro);
--      · informe da fila quando já há um mais recente no setor (ou, num
--        "indisponível", em algum setor filho) → grava só no histórico;
--      · p_is_offline marca o informe e as linhas geradas pela cascata.
--
-- Conferido no banco vivo em 2026-11-28: nenhuma view/função calcula
-- disponibilidade ordenando ou agrupando por assets_available.created_at.
--
-- APLICAR ANTES de publicar a versão do app que informa sem internet.
-- Idempotente. Para voltar: arquivo _DOWN.
-- ==============================================================================

BEGIN;

-- 1) Colunas --------------------------------------------------------------------
ALTER TABLE public.assets_available ADD COLUMN IF NOT EXISTS offline_uuid uuid;
ALTER TABLE public.assets_available ADD COLUMN IF NOT EXISTS offline_applied boolean;
-- Registros existentes ficam false; o padrão só passa a ler a variável depois.
ALTER TABLE public.assets_available ADD COLUMN IF NOT EXISTS is_offline boolean NOT NULL DEFAULT false;
ALTER TABLE public.assets_available ALTER COLUMN is_offline
    SET DEFAULT (coalesce(current_setting('siges.offline_report', true), '') = 'on');

CREATE UNIQUE INDEX IF NOT EXISTS uq_assets_available_offline_uuid
    ON public.assets_available (offline_uuid) WHERE offline_uuid IS NOT NULL;

-- 2) Função ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.assets_available_offline(
    p_offline_uuid uuid,
    p_is_offline boolean,
    p_payload jsonb
) RETURNS jsonb
    LANGUAGE plpgsql
    SECURITY INVOKER
    SET search_path TO 'public'
    AS $$
DECLARE
    v_node_id      integer := (p_payload->>'p_unit_asset_tag_id')::integer;
    v_is_available boolean := (p_payload->>'p_is_available')::boolean;
    v_now          timestamp := timezone('America/Sao_Paulo', now());
    v_reported     timestamp;
    v_node_last    timestamp;
    v_older        boolean;
    v_new_id       bigint;
    v_applied      boolean;
BEGIN
    IF p_offline_uuid IS NULL OR v_node_id IS NULL OR v_is_available IS NULL THEN
        RAISE EXCEPTION 'Informe de disponibilidade incompleto';
    END IF;

    -- Informes da mesma unidade (setor, pais e filhos) entram em fila, inclusive
    -- o reenvio que chega com a chamada original ainda rodando.
    PERFORM pg_advisory_xact_lock(hashtextextended('assets_available_unit:' || COALESCE(p_payload->>'p_unit_id', ''), 0));

    SELECT n.last_reported_at INTO v_node_last
    FROM public.cfg_units_assets_tags n
    WHERE n.id = v_node_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Setor % não encontrado', v_node_id;
    END IF;

    SELECT a.id, a.offline_applied INTO v_new_id, v_applied
    FROM public.assets_available a
    WHERE a.offline_uuid = p_offline_uuid;
    IF FOUND THEN
        RETURN jsonb_build_object('id', v_new_id, 'applied', COALESCE(v_applied, true));
    END IF;

    -- O horário do aparelho não pode estar no futuro (relógio errado).
    v_reported := LEAST(COALESCE((p_payload->>'p_reported_at')::timestamp, v_now), v_now);

    -- "Antigo" só vale para o que veio da fila: o informe com internet é o de
    -- agora, mesmo com o relógio do aparelho atrasado (como sempre foi).
    v_older := COALESCE(p_is_offline AND v_node_last > v_reported, false);
    IF p_is_offline AND NOT v_older AND NOT v_is_available THEN
        WITH RECURSIVE edges AS (
            SELECT d.parent_id, d.id AS child_id
            FROM public.cfg_units_assets_tags d
            WHERE d.parent_id IS NOT NULL AND d.is_deleted = FALSE AND d.is_active = TRUE
            UNION
            SELECT l.parent_id, l.unit_asset_tag_id
            FROM public.cfg_units_assets_tags_links l
            JOIN public.cfg_units_assets_tags d ON d.id = l.unit_asset_tag_id
            WHERE d.is_deleted = FALSE AND d.is_active = TRUE
        ),
        reach AS (
            SELECT child_id AS id FROM edges WHERE parent_id = v_node_id
            UNION
            SELECT e.child_id FROM edges e JOIN reach r ON e.parent_id = r.id
        )
        SELECT EXISTS (
            SELECT 1 FROM public.cfg_units_assets_tags n
            JOIN reach r ON r.id = n.id
            WHERE n.last_reported_at > v_reported
        ) INTO v_older;
    END IF;

    IF p_is_offline THEN
        PERFORM set_config('siges.offline_report', 'on', true);
    END IF;

    IF v_older THEN
        -- Só histórico: situação, cascata e "último informe" do setor não mudam.
        INSERT INTO public.assets_available (
            unit_asset_tag_id, unit_id, asset_tag_id, asset_tag_sub_id,
            is_available, asset_unavailable_reason_id, comments,
            created_user_id, reported_user_id,
            operation_record, created_at, reported_at,
            reported_latitude, reported_longitude, unit_latitude, unit_longitude,
            unit_reported_distance_m, provider_company_id, is_web, processing_id
        ) VALUES (
            v_node_id,
            (p_payload->>'p_unit_id')::integer,
            (p_payload->>'p_asset_tag_id')::integer,
            (p_payload->>'p_asset_tag_sub_id')::integer,
            v_is_available,
            COALESCE((p_payload->>'p_reason_id')::integer, 0),
            p_payload->>'p_comments',
            (p_payload->>'p_reported_by_id')::integer,
            (p_payload->>'p_reported_by_id')::integer,
            (p_payload->>'p_operation_record')::numeric,
            v_now, v_reported,
            (p_payload->>'p_reported_latitude')::double precision,
            (p_payload->>'p_reported_longitude')::double precision,
            (p_payload->>'p_unit_latitude')::double precision,
            (p_payload->>'p_unit_longitude')::double precision,
            (p_payload->>'p_unit_reported_distance')::double precision,
            (p_payload->>'p_provider_company_id')::integer,
            (p_payload->>'p_is_web')::boolean,
            2
        ) RETURNING id INTO v_new_id;
    ELSE
        -- Mesmo processamento do informe com internet (cascata incluída).
        v_new_id := public.report_unit_asset_tag_availability(
            p_unit_asset_tag_id    => v_node_id,
            p_is_available         => v_is_available,
            p_reason_id            => (p_payload->>'p_reason_id')::integer,
            p_comments             => p_payload->>'p_comments',
            p_reported_by_id       => (p_payload->>'p_reported_by_id')::integer,
            p_file_path            => p_payload->>'p_file_path',
            p_file_name            => p_payload->>'p_file_name',
            p_unit_id              => (p_payload->>'p_unit_id')::integer,
            p_asset_tag_id         => (p_payload->>'p_asset_tag_id')::integer,
            p_asset_tag_sub_id     => (p_payload->>'p_asset_tag_sub_id')::integer,
            p_operation_record     => (p_payload->>'p_operation_record')::numeric,
            p_created_at           => v_now::text,
            p_reported_at          => v_reported::text,
            p_reported_latitude    => (p_payload->>'p_reported_latitude')::double precision,
            p_reported_longitude   => (p_payload->>'p_reported_longitude')::double precision,
            p_unit_latitude        => (p_payload->>'p_unit_latitude')::double precision,
            p_unit_longitude       => (p_payload->>'p_unit_longitude')::double precision,
            p_unit_reported_distance => (p_payload->>'p_unit_reported_distance')::double precision,
            p_provider_company_id  => (p_payload->>'p_provider_company_id')::integer,
            p_is_web               => (p_payload->>'p_is_web')::boolean
        );
    END IF;

    PERFORM set_config('siges.offline_report', '', true);

    UPDATE public.assets_available
    SET offline_uuid = p_offline_uuid, offline_applied = NOT v_older
    WHERE id = v_new_id;

    RETURN jsonb_build_object('id', v_new_id, 'applied', NOT v_older);
END;
$$;

REVOKE ALL ON FUNCTION public.assets_available_offline(uuid, boolean, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assets_available_offline(uuid, boolean, jsonb) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
