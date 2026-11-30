-- Reverte 20261120_create_ova_edit_sessions.sql
-- 1) Volta flow_order_visit_asset_transition_v1 para a versão da Task 3
--    (20261120_create_flow_order_visit_asset_transition_v1.sql, copiada abaixo sem
--    alteração): review/approve deixam de exigir sessão.
-- 2) Remove a RPC da sessão, as funções internas e a tabela de sessões (sem
--    CASCADE; nada depende delas depois do passo 1). Os logs 'review_cancelled'
--    já gravados ficam em orders_visits_assets_processing_logs.
BEGIN;

-- ── 2) RPC de transição ──────────────────────────────────────────────────────
-- Payload: { ova_id: bigint, action: text, expected_from: smallint,
--            notes?: text, reason_id?: smallint, client_uuid?: uuid }
-- Retorno: { success, message, code?: 'conflict'|'forbidden'|'invalid', processing_id? }
--
-- Ordem das travas: VISITA -> OVA -> ATIVO. É a mesma ordem do trigger de
-- arquivamento (UPDATE da visita -> UPDATE dos OVAs) e dos gatilhos de rateio
-- (UPDATE da visita -> UPDATE dos OVAs); travar o OVA antes da visita poderia
-- dar deadlock com o "Arquivar visita" do APK. O ov_id é lido sem trava antes
-- (não muda) e o OVA é relido com FOR UPDATE.
CREATE OR REPLACE FUNCTION public.flow_order_visit_asset_transition_v1(payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_now          timestamp := TIMEZONE('America/Sao_Paulo', CURRENT_TIMESTAMP);
    v_user_id      bigint;
    v_user_name    text;
    v_is_admin     boolean;
    v_ova_id       bigint;
    v_action       text;
    v_expected     smallint;
    v_notes        text;
    v_reason_id    smallint;
    v_client_uuid  uuid;
    v_ov_id        bigint;
    v_visit        public.orders_visits%ROWTYPE;
    v_ova          public.orders_visits_assets%ROWTYPE;
    v_asset        public.assets%ROWTYPE;
    v_contract_id  bigint;
    v_from         smallint;
    v_to           smallint;
    v_allowed_from smallint[];
    v_is_manager   boolean;
    v_reason_desc  text;
    v_moved        boolean := false;
    v_status_at    timestamp;
    v_keys         text[];
    v_asset_json   jsonb;
    v_snapshot     jsonb;
    v_applied      jsonb;
    v_log          record;
    v_has_match    boolean;
    v_dup_ova_id   bigint;
    v_dup_to       smallint;
    v_constraint   text;
    v_message      text;
BEGIN
    -- 1. Identidade
    IF auth.uid() IS NULL THEN
        RETURN jsonb_build_object('success', false, 'code', 'forbidden',
            'message', 'Usuário não autenticado.');
    END IF;

    SELECT u.id, COALESCE(NULLIF(u.name_short, ''), u.name_full), COALESCE(u.is_admin_super, false)
      INTO v_user_id, v_user_name, v_is_admin
      FROM public.users u
     WHERE u.uuid = auth.uid();

    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'code', 'forbidden',
            'message', 'Usuário não encontrado.');
    END IF;

    -- Payload (valores malformados -> invalid, sem estourar erro)
    BEGIN
        v_ova_id      := NULLIF(payload->>'ova_id', '')::bigint;
        v_action      := NULLIF(btrim(payload->>'action'), '');
        v_expected    := NULLIF(payload->>'expected_from', '')::smallint;
        v_notes       := NULLIF(btrim(payload->>'notes'), '');
        v_reason_id   := NULLIF(payload->>'reason_id', '')::smallint;
        v_client_uuid := NULLIF(payload->>'client_uuid', '')::uuid;
    EXCEPTION WHEN OTHERS THEN
        RETURN jsonb_build_object('success', false, 'code', 'invalid',
            'message', 'Parâmetros inválidos.');
    END;

    IF v_ova_id IS NULL OR v_action IS NULL OR v_expected IS NULL THEN
        RETURN jsonb_build_object('success', false, 'code', 'invalid',
            'message', 'Parâmetros inválidos: informe ova_id, action e expected_from.');
    END IF;

    IF v_action NOT IN ('report', 'revert_draft', 'review', 'reject', 'approve', 'reopen') THEN
        RETURN jsonb_build_object('success', false, 'code', 'invalid',
            'message', 'Ação inválida.');
    END IF;

    -- 2. Reenvio do mesmo clique: nada é gravado de novo
    IF v_client_uuid IS NOT NULL THEN
        SELECT l.ova_id, l.to_processing_id INTO v_dup_ova_id, v_dup_to
          FROM public.orders_visits_assets_processing_logs l
         WHERE l.client_uuid = v_client_uuid;
        IF FOUND THEN
            IF v_dup_ova_id IS DISTINCT FROM v_ova_id THEN
                RETURN jsonb_build_object('success', false, 'code', 'invalid',
                    'message', 'Identificador da operação já usado em outro relatório.');
            END IF;
            RETURN jsonb_build_object('success', true, 'message', 'Já processado.',
                'processing_id', v_dup_to);
        END IF;
    END IF;

    -- 3. Travas: visita -> OVA (ver comentário acima da função)
    SELECT ova.ov_id INTO v_ov_id
      FROM public.orders_visits_assets ova
     WHERE ova.id = v_ova_id
       AND COALESCE(ova.is_deleted, false) = false;

    IF v_ov_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'code', 'invalid',
            'message', 'Relatório do ativo não encontrado ou excluído.');
    END IF;

    SELECT * INTO v_visit
      FROM public.orders_visits
     WHERE id = v_ov_id
       AND COALESCE(is_deleted, false) = false
       FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'invalid',
            'message', 'Visita do relatório não encontrada ou excluída.');
    END IF;

    -- Escopo de clientes (SECURITY DEFINER ignora a RLS restritiva client_scope_all):
    -- mesma regra da policy de orders_visits (visita -> orders.client_id).
    IF NOT (public.fc_scope_is_unrestricted()
            OR EXISTS (SELECT 1 FROM public.orders o
                        WHERE o.id = v_visit.o_id
                          AND o.client_id = ANY (public.fc_scope_client_ids()))) THEN
        RETURN jsonb_build_object('success', false, 'code', 'forbidden',
            'message', 'Relatório fora do seu escopo de clientes.');
    END IF;

    SELECT * INTO v_ova
      FROM public.orders_visits_assets
     WHERE id = v_ova_id
       AND ov_id = v_ov_id
       AND COALESCE(is_deleted, false) = false
       FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'invalid',
            'message', 'Relatório do ativo não encontrado ou excluído.');
    END IF;

    -- Duplo toque simultâneo: o 2º esperou a trava; se o 1º já gravou, é reenvio.
    IF v_client_uuid IS NOT NULL THEN
        SELECT l.to_processing_id INTO v_dup_to
          FROM public.orders_visits_assets_processing_logs l
         WHERE l.client_uuid = v_client_uuid;
        IF FOUND THEN
            RETURN jsonb_build_object('success', true, 'message', 'Já processado.',
                'processing_id', v_dup_to);
        END IF;
    END IF;

    SELECT o.contract_id INTO v_contract_id
      FROM public.orders o
     WHERE o.id = v_visit.o_id;

    -- 4. Conflito: a etapa mudou desde que a tela carregou
    v_from := v_ova.processing_id::smallint;
    IF v_from IS DISTINCT FROM v_expected THEN
        RETURN jsonb_build_object('success', false, 'code', 'conflict',
            'message', 'O relatório mudou de etapa. Recarregue para ver a situação atual.');
    END IF;

    -- 5. Tabela de transições
    IF COALESCE(v_visit.ov_is_filed, false) OR v_visit.ov_approved_at IS NOT NULL THEN
        RETURN jsonb_build_object('success', false, 'code', 'invalid',
            'message', 'Visita aprovada ou arquivada: o relatório do ativo não pode mudar de etapa.');
    END IF;

    IF COALESCE(v_ova.is_filed, false) THEN
        RETURN jsonb_build_object('success', false, 'code', 'invalid',
            'message', 'Relatório do ativo arquivado não pode mudar de etapa.');
    END IF;

    CASE v_action
        WHEN 'report'       THEN v_allowed_from := ARRAY[1, 4]::smallint[]; v_to := 2;
        WHEN 'revert_draft' THEN v_allowed_from := ARRAY[2]::smallint[];    v_to := 1;
        WHEN 'review'       THEN v_allowed_from := ARRAY[2, 3]::smallint[]; v_to := 3;
        WHEN 'reject'       THEN v_allowed_from := ARRAY[2, 3]::smallint[]; v_to := 4;
        WHEN 'approve'      THEN v_allowed_from := ARRAY[2, 3]::smallint[]; v_to := 5;
        WHEN 'reopen'       THEN v_allowed_from := ARRAY[5]::smallint[];    v_to := 2;
    END CASE;

    IF v_from IS NULL OR NOT (v_from = ANY (v_allowed_from)) THEN
        RETURN jsonb_build_object('success', false, 'code', 'invalid',
            'message', 'Esta ação não é permitida na etapa atual do relatório.');
    END IF;

    IF v_action = 'revert_draft' THEN
        IF NOT v_is_admin AND v_visit.ov_team_leader_id IS DISTINCT FROM v_user_id THEN
            RETURN jsonb_build_object('success', false, 'code', 'forbidden',
                'message', 'Só o líder da visita pode voltar o relatório para rascunho.');
        END IF;
        IF v_visit.ov_processing_id IS DISTINCT FROM 1 THEN
            RETURN jsonb_build_object('success', false, 'code', 'invalid',
                'message', 'O relatório só volta para rascunho enquanto a visita está em rascunho.');
        END IF;

    ELSIF v_action = 'review' THEN
        IF NOT v_is_admin
           AND NOT public.fc_has_route_permission('orders_visits_processing_review', 'view') THEN
            RETURN jsonb_build_object('success', false, 'code', 'forbidden',
                'message', 'Você não tem permissão para revisar o relatório do ativo.');
        END IF;

    ELSIF v_action = 'reject' THEN
        IF NOT v_is_admin
           AND NOT public.fc_has_route_permission('orders_visits_processing_disapprove', 'view') THEN
            RETURN jsonb_build_object('success', false, 'code', 'forbidden',
                'message', 'Você não tem permissão para rejeitar o relatório do ativo.');
        END IF;
        IF v_reason_id IS NULL THEN
            RETURN jsonb_build_object('success', false, 'code', 'invalid',
                'message', 'Informe o motivo da rejeição.');
        END IF;
        IF v_reason_id = 99 AND btrim(COALESCE(v_notes, '')) = '' THEN
            RETURN jsonb_build_object('success', false, 'code', 'invalid',
                'message', 'Descreva o motivo da rejeição.');
        END IF;
        SELECT r.description INTO v_reason_desc
          FROM public.cfg_orders_visits_assets_rejection_reasons r
         WHERE r.id = v_reason_id
           AND COALESCE(r.is_available, true)
           AND NOT COALESCE(r.is_deleted, false);
        IF NOT FOUND THEN
            RETURN jsonb_build_object('success', false, 'code', 'invalid',
                'message', 'Motivo de rejeição inválido.');
        END IF;

    ELSIF v_action IN ('approve', 'reopen') THEN
        v_is_manager := v_contract_id IS NOT NULL AND EXISTS (
            SELECT 1 FROM public.contracts_managers m
             WHERE m.contract_id = v_contract_id
               AND m.manager_id  = v_user_id
               AND lower(m.role) = 'manager'
               AND COALESCE(m.is_deleted, false) = false
        );
        IF NOT v_is_admin AND NOT v_is_manager THEN
            RETURN jsonb_build_object('success', false, 'code', 'forbidden',
                'message', CASE WHEN v_action = 'approve'
                                THEN 'Só o gestor do contrato pode aprovar o relatório do ativo.'
                                ELSE 'Só o gestor do contrato pode estornar a aprovação do relatório do ativo.' END);
        END IF;
    END IF;

    -- 6. Gravação por ação (todas as recusas acima acontecem antes de gravar)
    IF v_action = 'report' THEN
        UPDATE public.orders_visits_assets
           SET processing_id         = 2,
               reported_user_id      = v_user_id,
               reported_at           = v_now,
               disapproved_user_id   = NULL,
               disapproved_at        = NULL,
               disapproved_notes     = NULL,
               disapproved_reason_id = NULL
         WHERE id = v_ova.id;
        v_message := 'Relatório reportado.';

    ELSIF v_action = 'revert_draft' THEN
        UPDATE public.orders_visits_assets
           SET processing_id = 1
         WHERE id = v_ova.id;
        v_message := 'Relatório voltou para rascunho.';

    ELSIF v_action = 'review' THEN
        UPDATE public.orders_visits_assets
           SET processing_id   = 3,
               revised_user_id = v_user_id,
               revised_at      = v_now
         WHERE id = v_ova.id;
        v_message := 'Relatório revisado.';

    ELSIF v_action = 'reject' THEN
        UPDATE public.orders_visits_assets
           SET processing_id         = 4,
               disapproved_user_id   = v_user_id,
               disapproved_at        = v_now,
               disapproved_notes     = v_notes,
               disapproved_reason_id = v_reason_id
         WHERE id = v_ova.id;

        -- A notificação nunca desfaz a rejeição: se o INSERT (ou o webhook do
        -- n8n disparado por ele) falhar, só este sub-bloco volta e a rejeição
        -- segue; o erro fica como WARNING no log do Postgres.
        IF v_ova.reported_user_id IS NOT NULL THEN
            BEGIN
                INSERT INTO public.users_notifications
                       (user_id_to, user_id_from, user_from_name_short, title, body, type,
                        ov_id, o_id, page_target, is_read, created_at)
                VALUES (v_ova.reported_user_id, v_user_id, v_user_name,
                        'Relatório do ativo rejeitado', v_reason_desc, 'ova_rejected',
                        v_visit.id, v_visit.o_id, 'visit', false, v_now);
            EXCEPTION WHEN OTHERS THEN
                RAISE WARNING 'flow_order_visit_asset_transition_v1: rejeição do OVA % sem notificação: %',
                    v_ova.id, SQLERRM;
            END;
        END IF;
        v_message := 'Relatório rejeitado.';

    ELSIF v_action = 'approve' THEN
        -- Movimentação: mesma regra de updateOrderVisitAssetProcessingStatus
        -- (visitsService.ts): só com is_moved e asset_id; aplica os after_* não
        -- nulos; status_at = COALESCE(ov_ended_at, agora) sempre. Exceção:
        -- after_unit_asset_tag_id = 0 (default da coluna) conta como não informado.
        v_moved := COALESCE(v_ova.is_moved, false) AND COALESCE(v_ova.asset_id, 0) <> 0;

        IF v_moved THEN
            SELECT * INTO v_asset FROM public.assets WHERE id = v_ova.asset_id FOR UPDATE;
            IF NOT FOUND THEN
                RETURN jsonb_build_object('success', false, 'code', 'invalid',
                    'message', 'Ativo do relatório não encontrado; a movimentação não pode ser aplicada.');
            END IF;

            v_status_at := COALESCE(v_visit.ov_ended_at, v_now);

            -- Só as colunas que serão alteradas
            v_keys := array_remove(ARRAY[
                CASE WHEN v_ova.after_status_id         IS NOT NULL THEN 'status_id' END,
                'status_at',
                CASE WHEN v_ova.after_unit_id           IS NOT NULL THEN 'unit_id' END,
                CASE WHEN v_ova.after_tag_id            IS NOT NULL THEN 'tag_id' END,
                CASE WHEN v_ova.after_tag_sub_id        IS NOT NULL THEN 'tag_sub_id' END,
                CASE WHEN NULLIF(v_ova.after_unit_asset_tag_id, 0) IS NOT NULL THEN 'unit_asset_tag_id' END,
                CASE WHEN v_ova.after_priority_id       IS NOT NULL THEN 'priority_id' END,
                CASE WHEN v_ova.moved_comments          IS NOT NULL THEN 'comments' END
            ]::text[], NULL);

            v_asset_json := to_jsonb(v_asset);
            SELECT jsonb_object_agg(k, v_asset_json -> k) INTO v_snapshot
              FROM unnest(v_keys) AS k;

            UPDATE public.assets
               SET status_id         = COALESCE(v_ova.after_status_id, status_id),
                   status_at         = v_status_at,
                   unit_id           = COALESCE(v_ova.after_unit_id, unit_id),
                   tag_id            = COALESCE(v_ova.after_tag_id, tag_id),
                   tag_sub_id        = COALESCE(v_ova.after_tag_sub_id, tag_sub_id),
                   unit_asset_tag_id = COALESCE(NULLIF(v_ova.after_unit_asset_tag_id, 0), unit_asset_tag_id),
                   priority_id       = COALESCE(v_ova.after_priority_id, priority_id),
                   comments          = COALESCE(v_ova.moved_comments, comments)
             WHERE id = v_asset.id
            RETURNING * INTO v_asset;

            -- Valores como ficaram gravados (mesma representação do snapshot)
            v_asset_json := to_jsonb(v_asset);
            SELECT jsonb_object_agg(k, v_asset_json -> k) INTO v_applied
              FROM unnest(v_keys) AS k;
        END IF;

        UPDATE public.orders_visits_assets
           SET processing_id    = 5,
               approved_user_id = v_user_id,
               approved_at      = v_now,
               after_status_at  = CASE WHEN v_moved THEN v_status_at ELSE after_status_at END
         WHERE id = v_ova.id;
        v_message := 'Relatório aprovado.';

    ELSIF v_action = 'reopen' THEN
        -- A aprovação vigente só é "nossa" se o último approve/reopen do log for
        -- um approve gravado no mesmo instante de approved_at (mesma transação).
        SELECT l.action, l.created_at, l.asset_snapshot, l.asset_applied INTO v_log
          FROM public.orders_visits_assets_processing_logs l
         WHERE l.ova_id = v_ova.id
           AND l.action IN ('approve', 'reopen')
         ORDER BY l.created_at DESC, l.id DESC
         LIMIT 1;
        v_has_match := FOUND;
        IF v_has_match THEN
            v_has_match := v_log.action = 'approve'
                       AND v_log.created_at IS NOT DISTINCT FROM v_ova.approved_at;
        END IF;

        IF v_has_match AND v_log.asset_snapshot IS NOT NULL THEN
            SELECT * INTO v_asset FROM public.assets WHERE id = v_ova.asset_id FOR UPDATE;
            IF NOT FOUND THEN
                RETURN jsonb_build_object('success', false, 'code', 'invalid',
                    'message', 'Ativo do relatório não encontrado; o estorno não pode desfazer a movimentação.');
            END IF;

            v_asset_json := to_jsonb(v_asset);
            IF EXISTS (
                SELECT 1 FROM jsonb_each(COALESCE(v_log.asset_applied, '{}'::jsonb)) e
                 WHERE (v_asset_json -> e.key) IS DISTINCT FROM e.value
            ) THEN
                RETURN jsonb_build_object('success', false, 'code', 'invalid',
                    'message', 'O ativo já foi movimentado depois desta aprovação; o estorno não pode desfazer a movimentação.');
            END IF;

            -- Restaura o asset_snapshot (não usa before_*)
            v_snapshot := v_log.asset_snapshot;
            UPDATE public.assets
               SET status_id         = CASE WHEN v_snapshot ? 'status_id'         THEN (v_snapshot->>'status_id')::bigint         ELSE status_id END,
                   status_at         = CASE WHEN v_snapshot ? 'status_at'         THEN (v_snapshot->>'status_at')::timestamp      ELSE status_at END,
                   unit_id           = CASE WHEN v_snapshot ? 'unit_id'           THEN (v_snapshot->>'unit_id')::bigint           ELSE unit_id END,
                   tag_id            = CASE WHEN v_snapshot ? 'tag_id'            THEN (v_snapshot->>'tag_id')::bigint            ELSE tag_id END,
                   tag_sub_id        = CASE WHEN v_snapshot ? 'tag_sub_id'        THEN (v_snapshot->>'tag_sub_id')::bigint        ELSE tag_sub_id END,
                   unit_asset_tag_id = CASE WHEN v_snapshot ? 'unit_asset_tag_id' THEN (v_snapshot->>'unit_asset_tag_id')::bigint ELSE unit_asset_tag_id END,
                   priority_id       = CASE WHEN v_snapshot ? 'priority_id'       THEN (v_snapshot->>'priority_id')::smallint     ELSE priority_id END,
                   comments          = CASE WHEN v_snapshot ? 'comments'          THEN (v_snapshot->>'comments')                  ELSE comments END
             WHERE id = v_asset.id;
            v_snapshot := NULL;  -- o log do reopen não guarda snapshot (só o approve)

        ELSIF NOT v_has_match
              AND COALESCE(v_ova.is_moved, false) AND COALESCE(v_ova.asset_id, 0) <> 0 THEN
            RETURN jsonb_build_object('success', false, 'code', 'invalid',
                'message', 'Aprovação antiga sem registro dos dados anteriores do ativo; ajuste o ativo manualmente.');
        END IF;

        UPDATE public.orders_visits_assets
           SET processing_id    = 2,
               approved_user_id = NULL,
               approved_at      = NULL
         WHERE id = v_ova.id;
        v_message := 'Aprovação estornada; o relatório voltou para reportado.';
    END IF;

    -- 7. Histórico + contadores
    INSERT INTO public.orders_visits_assets_processing_logs
           (ova_id, ov_id, action, from_processing_id, to_processing_id, user_id,
            notes, reason_id, changed_fields, asset_snapshot, asset_applied,
            client_uuid, created_at)
    VALUES (v_ova.id, v_ova.ov_id, v_action, v_from, v_to, v_user_id,
            v_notes, CASE WHEN v_action = 'reject' THEN v_reason_id END, NULL,
            v_snapshot, v_applied, v_client_uuid, v_now);

    PERFORM public.fc_ova_sync_visit_counters(v_ova.ov_id);

    RETURN jsonb_build_object('success', true, 'message', v_message, 'processing_id', v_to);

EXCEPTION
    WHEN unique_violation THEN
        -- Corrida de duplo toque que passou pelas duas checagens: tudo desta
        -- chamada foi desfeito; vale o que a outra chamada gravou.
        GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
        IF v_constraint = 'uq_ova_processing_logs_client_uuid' THEN
            SELECT l.to_processing_id INTO v_dup_to
              FROM public.orders_visits_assets_processing_logs l
             WHERE l.client_uuid = v_client_uuid;
            RETURN jsonb_build_object('success', true, 'message', 'Já processado.',
                'processing_id', v_dup_to);
        END IF;
        RETURN jsonb_build_object('success', false,
            'message', 'Erro ao mudar a etapa do relatório do ativo: ' || SQLERRM);
    WHEN OTHERS THEN
        RETURN jsonb_build_object('success', false,
            'message', 'Erro ao mudar a etapa do relatório do ativo: ' || SQLERRM);
END;
$$;

REVOKE ALL ON FUNCTION public.flow_order_visit_asset_transition_v1(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.flow_order_visit_asset_transition_v1(jsonb) TO authenticated;

COMMENT ON FUNCTION public.flow_order_visit_asset_transition_v1(jsonb) IS
'Flow: ova-transition v1.0.0 — Muda a etapa (processing_id) do relatório do ativo: report, revert_draft, review, reject, approve (aplica movimentação com asset_snapshot), reopen (restaura o snapshot). Confere expected_from (conflict), papel (forbidden) e condições (invalid); idempotente por client_uuid; grava orders_visits_assets_processing_logs e recalcula os contadores da visita.';

DROP FUNCTION IF EXISTS public.flow_order_visit_asset_edit_v1(jsonb);
DROP FUNCTION IF EXISTS public.fc_ova_edit_session_restore(bigint, bigint, character varying, text);
DROP FUNCTION IF EXISTS public.fc_ova_edit_session_photo_refs(jsonb, jsonb);
DROP FUNCTION IF EXISTS public.fc_ova_edit_session_changed_fields(jsonb, bigint);
DROP FUNCTION IF EXISTS public.fc_ova_edit_session_snapshot(bigint);
DROP FUNCTION IF EXISTS public.fc_ova_edit_session_skipped_column(text);
DROP TABLE IF EXISTS public.orders_visits_assets_edit_sessions;

COMMIT;

NOTIFY pgrst, 'reload schema';
