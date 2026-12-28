-- ==============================================================================
-- Migration: 20261295_fn_order_visit_asset_swap.sql
-- "Trocar Ativo (Ativo Errado)" em uma única transação: relatório, materiais,
-- movimentação, plano de manutenção, capa e cadastro dos dois ativos.
-- Desenho: docs/superpowers/specs/2026-12-28-troca-de-ativo-completa-design.md
--
-- p_confirm = false: confere os bloqueios e devolve o resumo, sem gravar.
-- p_confirm = true : grava tudo ou nada e devolve o mesmo resumo.
--
-- SECURITY DEFINER só porque orders_visits_maintenances_plans não aceita escrita
-- do usuário (as funções de aprovar e estornar a visita fazem o mesmo).
--
-- Só cria uma função; não altera tabelas nem views. Idempotente.
-- Depois de aplicar: reiniciar o container "rest".
-- Reverter: 20261295_fn_order_visit_asset_swap_DOWN.sql
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fn_order_visit_asset_swap(
    p_ova_id bigint,
    p_new_asset_id bigint,
    p_confirm boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
    v_user_id        bigint;
    r                public.orders_visits_assets%ROWTYPE;  -- relatório
    w                public.assets%ROWTYPE;                -- ativo errado
    n                public.assets%ROWTYPE;                -- ativo certo
    d                public.orders_visits_assets%ROWTYPE;  -- destino do ativo certo
    v_ov_id          bigint;
    v_visit_filed    boolean;
    v_moved          boolean;
    v_place_changed  boolean;
    v_status_changed boolean;
    v_prio_changed   boolean;
    v_at_destination boolean;
    v_at_origin      boolean;
    v_revert_wrong   boolean := false;
    v_move_new       boolean := false;
    v_new_kept       boolean := false;
    v_remove_plan    boolean := false;
    v_remove_cover   boolean := false;
    v_plan_type_id   bigint;
    v_materials      integer;
    v_folder         text;
    v_now            timestamp := timezone('America/Sao_Paulo', now());
BEGIN
    SELECT u.id INTO v_user_id FROM public.users u WHERE u.uuid = auth.uid() LIMIT 1;
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Usuário não identificado.' USING ERRCODE = '42501';
    END IF;

    -- Visita antes do relatório: mesma ordem de trava da aprovação e do estorno.
    SELECT ova.ov_id INTO v_ov_id FROM public.orders_visits_assets ova WHERE ova.id = p_ova_id;
    SELECT COALESCE(ov.ov_is_filed, false) INTO v_visit_filed
      FROM public.orders_visits ov WHERE ov.id = v_ov_id FOR UPDATE;
    SELECT * INTO r FROM public.orders_visits_assets ova
     WHERE ova.id = p_ova_id AND NOT COALESCE(ova.is_deleted, false) FOR UPDATE;
    IF r.id IS NULL THEN
        RAISE EXCEPTION 'Relatório do ativo não encontrado.' USING ERRCODE = 'P0002';
    END IF;

    PERFORM 1 FROM public.assets a WHERE a.id IN (r.asset_id, p_new_asset_id) ORDER BY a.id FOR UPDATE;
    SELECT * INTO w FROM public.assets a WHERE a.id = r.asset_id;
    SELECT * INTO n FROM public.assets a WHERE a.id = p_new_asset_id AND NOT COALESCE(a.is_deleted, false);

    -- ── Bloqueios ────────────────────────────────────────────────────────────
    IF n.id IS NULL THEN
        RAISE EXCEPTION 'Novo ativo não encontrado no sistema.';
    END IF;
    IF n.id = r.asset_id THEN
        RAISE EXCEPTION 'O ativo escolhido já é o deste relatório.';
    END IF;
    IF v_visit_filed OR COALESCE(r.is_filed, false) THEN
        RAISE EXCEPTION 'A visita está arquivada: não é possível trocar o ativo.';
    END IF;
    -- unique_ov_asset vale também para linha excluída.
    IF EXISTS (SELECT 1 FROM public.orders_visits_assets x WHERE x.ov_id = r.ov_id AND x.asset_id = n.id) THEN
        RAISE EXCEPTION 'O ativo escolhido já está nesta visita.';
    END IF;

    -- ── Movimentação: o que ela mudou (vazio no destino = não mudou) ─────────
    v_moved := COALESCE(r.is_moved, false);
    v_place_changed := v_moved AND (
           (COALESCE(r.after_unit_id, 0) <> 0 AND r.after_unit_id IS DISTINCT FROM r.before_unit_id)
        OR (COALESCE(r.after_unit_asset_tag_id, 0) <> 0 AND r.after_unit_asset_tag_id IS DISTINCT FROM r.before_unit_asset_tag_id)
        OR (COALESCE(r.after_tag_id, 0) <> 0 AND r.after_tag_id IS DISTINCT FROM r.before_tag_id)
        OR (COALESCE(r.after_tag_sub_id, 0) <> 0 AND r.after_tag_sub_id IS DISTINCT FROM r.before_tag_sub_id)
        OR (COALESCE(r.after_client_id, 0) <> 0 AND r.after_client_id IS DISTINCT FROM r.before_client_id)
        OR COALESCE(r.after_tag_sub_location_id, 0) <> COALESCE(r.before_tag_sub_location_id, 0)
        OR COALESCE(r.after_location, '') <> COALESCE(r.before_location, '')
    );
    v_status_changed := v_moved AND r.after_status_id IS NOT NULL AND r.after_status_id IS DISTINCT FROM r.before_status_id;
    v_prio_changed := v_moved AND r.after_priority_id IS NOT NULL AND r.after_priority_id IS DISTINCT FROM r.before_priority_id;

    -- ── Destino do ativo certo ───────────────────────────────────────────────
    d := r;
    IF v_place_changed THEN
        d.after_unit_id           := COALESCE(NULLIF(r.after_unit_id, 0), r.before_unit_id);
        d.after_unit_asset_tag_id := COALESCE(NULLIF(r.after_unit_asset_tag_id, 0), r.before_unit_asset_tag_id);
        d.after_tag_id            := COALESCE(NULLIF(r.after_tag_id, 0), r.before_tag_id);
        d.after_tag_sub_id        := COALESCE(NULLIF(r.after_tag_sub_id, 0), r.before_tag_sub_id);
        d.after_client_id         := COALESCE(NULLIF(r.after_client_id, 0), r.before_client_id);
    ELSE
        d.after_unit_id             := n.unit_id;
        d.after_unit_asset_tag_id   := n.unit_asset_tag_id;
        d.after_tag_id              := n.tag_id;
        d.after_tag_sub_id          := n.tag_sub_id;
        d.after_tag_sub_location_id := n.tag_sub_location_id;
        d.after_client_id           := n.client_id;
        d.after_location            := n.location;
    END IF;
    IF NOT v_status_changed THEN d.after_status_id := n.status_id; END IF;
    IF NOT v_prio_changed THEN d.after_priority_id := n.priority_id; END IF;
    IF NOT v_moved THEN d.after_status_at := n.status_at; END IF;

    -- ── Movimentação já aplicada ao cadastro (approved_at fica após o estorno) ─
    IF v_moved AND (r.processing_id = 5 OR r.approved_at IS NOT NULL) THEN
        v_at_destination :=
                (NOT v_status_changed OR w.status_id IS NOT DISTINCT FROM r.after_status_id)
            AND (NOT v_prio_changed OR w.priority_id IS NOT DISTINCT FROM r.after_priority_id)
            AND (NOT v_place_changed OR (
                    COALESCE(w.unit_id, 0) = COALESCE(d.after_unit_id, 0)
                AND COALESCE(w.unit_asset_tag_id, 0) = COALESCE(d.after_unit_asset_tag_id, 0)
                AND COALESCE(w.tag_id, 0) = COALESCE(d.after_tag_id, 0)
                AND COALESCE(w.tag_sub_id, 0) = COALESCE(d.after_tag_sub_id, 0)
                AND COALESCE(w.tag_sub_location_id, 0) = COALESCE(r.after_tag_sub_location_id, 0)));
        v_at_origin :=
                (NOT v_status_changed OR w.status_id IS NOT DISTINCT FROM r.before_status_id)
            AND (NOT v_prio_changed OR w.priority_id IS NOT DISTINCT FROM r.before_priority_id)
            AND (NOT v_place_changed OR (
                    COALESCE(w.unit_id, 0) = COALESCE(r.before_unit_id, 0)
                AND COALESCE(w.unit_asset_tag_id, 0) = COALESCE(r.before_unit_asset_tag_id, 0)
                AND COALESCE(w.tag_id, 0) = COALESCE(r.before_tag_id, 0)
                AND COALESCE(w.tag_sub_id, 0) = COALESCE(r.before_tag_sub_id, 0)
                AND COALESCE(w.tag_sub_location_id, 0) = COALESCE(r.before_tag_sub_location_id, 0)));

        IF v_at_destination THEN
            v_revert_wrong := true;
        ELSIF NOT v_at_origin THEN
            RAISE EXCEPTION 'O ativo errado foi alterado depois da aprovação desta visita. Corrija o cadastro dele antes de trocar.';
        END IF;

        IF r.processing_id = 5 THEN
            v_move_new :=
                   n.status_id IS DISTINCT FROM d.after_status_id
                OR n.priority_id IS DISTINCT FROM d.after_priority_id
                OR COALESCE(n.unit_id, 0) <> COALESCE(d.after_unit_id, 0)
                OR COALESCE(n.unit_asset_tag_id, 0) <> COALESCE(d.after_unit_asset_tag_id, 0)
                OR COALESCE(n.tag_id, 0) <> COALESCE(d.after_tag_id, 0)
                OR COALESCE(n.tag_sub_id, 0) <> COALESCE(d.after_tag_sub_id, 0)
                OR COALESCE(n.tag_sub_location_id, 0) <> COALESCE(d.after_tag_sub_location_id, 0);
            -- Situação do ativo certo mais nova que a visita: o cadastro dele prevalece.
            IF v_move_new AND n.status_at > r.after_status_at THEN
                v_move_new := false;
                v_new_kept := true;
            END IF;
        END IF;
    END IF;

    -- ── Plano de manutenção de outro tipo de ativo ───────────────────────────
    IF COALESCE(r.maintenance_plan_id, 0) <> 0 THEN
        SELECT p.asset_type_id INTO v_plan_type_id
          FROM public.maintenances_plans p WHERE p.id = r.maintenance_plan_id;
        IF v_plan_type_id IS NOT NULL AND v_plan_type_id IS DISTINCT FROM n.type_id THEN
            IF EXISTS (
                SELECT 1 FROM public.orders_visits_assets_activities c
                 WHERE c.ova_id = r.id AND c.maintenance_plan_id = r.maintenance_plan_id
                   AND NOT COALESCE(c.is_deleted, false)
                   AND (c.status IS NOT NULL OR COALESCE(c.comments, '') <> ''
                        OR COALESCE(c.img_files_names, '[]'::jsonb) NOT IN ('[]'::jsonb, 'null'::jsonb))
            ) THEN
                RAISE EXCEPTION 'O checklist preenchido é de um plano de manutenção que não serve para o tipo do ativo escolhido.';
            END IF;
            v_remove_plan := true;
        END IF;
    END IF;

    -- ── Capa do ativo errado tirada deste relatório ──────────────────────────
    v_remove_cover := w.img_file_name IS NOT NULL AND (
           (rtrim(w.img_file_path, '/') = rtrim(r.before_img_file_path, '/')
            AND COALESCE(r.before_img_files_names @> to_jsonb(w.img_file_name::text), false))
        OR (rtrim(w.img_file_path, '/') = rtrim(r.after_img_file_path, '/')
            AND COALESCE(r.after_img_files_names @> to_jsonb(w.img_file_name::text), false)));
    v_remove_cover := COALESCE(v_remove_cover, false);

    SELECT count(*) INTO v_materials
      FROM public.orders_visits_assets_materials m
     WHERE m.ov_id = r.ov_id AND m.asset_id = r.asset_id AND NOT COALESCE(m.is_deleted, false);

    -- ── Gravação ─────────────────────────────────────────────────────────────
    IF p_confirm IS TRUE THEN
        -- Relatório antigo sem a pasta das fotos: a tela a monta pelo ativo. Fixa antes de trocar.
        SELECT 'companies/' || v.o_company_id || '/assets/' || r.asset_id INTO v_folder
          FROM public.v_orders_visits_assets v WHERE v.id = r.id;

        UPDATE public.orders_visits_assets SET
            asset_id                   = n.id,
            before_unit_id             = n.unit_id,
            before_unit_asset_tag_id   = n.unit_asset_tag_id,
            before_tag_id              = n.tag_id,
            before_tag_sub_id          = n.tag_sub_id,
            before_tag_sub_location_id = n.tag_sub_location_id,
            before_client_id           = n.client_id,
            before_location            = n.location,
            before_status_id           = n.status_id,
            before_status_at           = n.status_at,
            before_priority_id         = n.priority_id,
            after_unit_id              = d.after_unit_id,
            after_unit_asset_tag_id    = d.after_unit_asset_tag_id,
            after_tag_id               = d.after_tag_id,
            after_tag_sub_id           = d.after_tag_sub_id,
            after_tag_sub_location_id  = d.after_tag_sub_location_id,
            after_client_id            = d.after_client_id,
            after_location             = d.after_location,
            after_status_id            = d.after_status_id,
            after_status_at            = d.after_status_at,
            after_priority_id          = d.after_priority_id,
            before_img_file_path = CASE WHEN before_img_file_path IS NULL AND before_img_files_names IS NOT NULL
                                        THEN v_folder ELSE before_img_file_path END,
            after_img_file_path  = CASE WHEN after_img_file_path IS NULL AND after_img_files_names IS NOT NULL
                                        THEN v_folder ELSE after_img_file_path END,
            recorder_waiver_reason = CASE WHEN COALESCE(processing_id, 1) IN (1, 4) THEN NULL ELSE recorder_waiver_reason END,
            maintenance_plan_id       = CASE WHEN v_remove_plan THEN NULL ELSE maintenance_plan_id END,
            maintenance_plan_progress = CASE WHEN v_remove_plan THEN 0 ELSE maintenance_plan_progress END,
            updated_user_id = v_user_id,
            updated_at      = v_now
         WHERE id = r.id;

        -- Depois do relatório: o gatilho recalcula o total pelo ativo já trocado.
        UPDATE public.orders_visits_assets_materials
           SET asset_id = n.id, updated_user_id = v_user_id, updated_at = v_now
         WHERE ov_id = r.ov_id AND asset_id = r.asset_id;

        UPDATE public.orders_visits_assets_activities
           SET img_file_path = v_folder
         WHERE ova_id = r.id AND img_file_path IS NULL AND v_folder IS NOT NULL
           AND COALESCE(img_files_names, '[]'::jsonb) NOT IN ('[]'::jsonb, 'null'::jsonb);

        IF v_remove_plan THEN
            UPDATE public.orders_visits_assets_activities
               SET is_deleted = true, deleted_user_id = v_user_id, deleted_at = v_now
             WHERE ova_id = r.id AND maintenance_plan_id = r.maintenance_plan_id
               AND NOT COALESCE(is_deleted, false);
            DELETE FROM public.orders_visits_maintenances_plans vp
             WHERE vp.ov_id = r.ov_id AND vp.maintenance_plan_id = r.maintenance_plan_id
               AND NOT EXISTS (SELECT 1 FROM public.orders_visits_assets x
                                WHERE x.ov_id = r.ov_id AND x.maintenance_plan_id = r.maintenance_plan_id
                                  AND NOT COALESCE(x.is_deleted, false));
        END IF;

        IF v_revert_wrong OR v_remove_cover THEN
            UPDATE public.assets SET
                status_id   = CASE WHEN v_revert_wrong AND v_status_changed THEN r.before_status_id ELSE status_id END,
                status_at   = CASE WHEN v_revert_wrong AND status_at IS NOT DISTINCT FROM r.after_status_at
                                   THEN r.before_status_at ELSE status_at END,
                priority_id = CASE WHEN v_revert_wrong AND v_prio_changed THEN r.before_priority_id ELSE priority_id END,
                unit_id     = CASE WHEN v_revert_wrong AND v_place_changed THEN r.before_unit_id ELSE unit_id END,
                tag_id      = CASE WHEN v_revert_wrong AND v_place_changed THEN r.before_tag_id ELSE tag_id END,
                tag_sub_id  = CASE WHEN v_revert_wrong AND v_place_changed THEN r.before_tag_sub_id ELSE tag_sub_id END,
                unit_asset_tag_id   = CASE WHEN v_revert_wrong AND v_place_changed
                                           THEN NULLIF(r.before_unit_asset_tag_id, 0) ELSE unit_asset_tag_id END,
                tag_sub_location_id = CASE WHEN v_revert_wrong AND v_place_changed
                                           THEN r.before_tag_sub_location_id ELSE tag_sub_location_id END,
                -- O comentário anterior não está no relatório (fica só na auditoria).
                comments    = CASE WHEN v_revert_wrong AND comments = r.moved_comments THEN NULL ELSE comments END,
                img_file_path       = CASE WHEN v_remove_cover THEN NULL ELSE img_file_path END,
                img_file_name       = CASE WHEN v_remove_cover THEN NULL ELSE img_file_name END,
                img_file_name_thumb = CASE WHEN v_remove_cover THEN NULL ELSE img_file_name_thumb END,
                updated_user_id = v_user_id,
                updated_at      = v_now
             WHERE id = w.id;
        END IF;

        IF v_move_new THEN
            UPDATE public.assets SET
                status_id           = d.after_status_id,
                status_at           = COALESCE(r.after_status_at, status_at),
                priority_id         = d.after_priority_id,
                unit_id             = d.after_unit_id,
                tag_id              = d.after_tag_id,
                tag_sub_id          = d.after_tag_sub_id,
                unit_asset_tag_id   = NULLIF(d.after_unit_asset_tag_id, 0),
                tag_sub_location_id = d.after_tag_sub_location_id,
                comments            = COALESCE(r.moved_comments, comments),
                updated_user_id     = v_user_id,
                updated_at          = v_now
             WHERE id = n.id;
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'old_asset', w.description,
        'new_asset', n.description,
        'materials', v_materials,
        'moved', v_moved,
        'old_reverted', v_revert_wrong,
        'new_moved', v_move_new,
        'new_kept', v_new_kept,
        'plan_removed', v_remove_plan,
        'cover_removed', v_remove_cover
    );
END;
$$;

COMMENT ON FUNCTION public.fn_order_visit_asset_swap(bigint, bigint, boolean) IS
    'Troca o ativo do relatório da visita (ativo errado) e corrige o cadastro dos dois ativos. p_confirm = false só devolve o resumo.';

REVOKE ALL ON FUNCTION public.fn_order_visit_asset_swap(bigint, bigint, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_order_visit_asset_swap(bigint, bigint, boolean) TO authenticated, service_role;

COMMIT;
