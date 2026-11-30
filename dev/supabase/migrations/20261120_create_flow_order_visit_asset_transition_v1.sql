-- ==============================================================================
-- Migration: 20261120_create_flow_order_visit_asset_transition_v1.sql
-- Fluxo do relatório do ativo (orders_visits_assets = OVA): etapas no servidor.
--   1. fc_ova_sync_visit_counters(p_ov_id)       contadores da visita (interna)
--   2. flow_order_visit_asset_transition_v1(jsonb) RPC única de mudança de etapa
--   3. fc_orders_visits_file_assets() + trigger tgr_orders_visits_file_assets
--      (arquivar a visita arquiva em cascata os ativos aprovados)
--
-- processing_id: 1 Rascunho, 2 Reportado, 3 Revisado, 4 Rejeitado, 5 Aprovado.
-- Tabela de transições (igual a utils/assetReportFlow.ts):
--   report       1,4 -> 2  qualquer usuário
--   revert_draft 2   -> 1  líder da visita; condição: visita ov_processing_id = 1
--   review       2,3 -> 3  permissão orders_visits_processing_review (view)
--   reject       2,3 -> 4  permissão orders_visits_processing_disapprove (view); reason_id obrigatório
--   approve      2,3 -> 5  gestor do contrato; aplica a movimentação se is_moved
--   reopen       5   -> 2  gestor do contrato; desfaz a movimentação (asset_snapshot)
--   is_admin_super passa em todo PAPEL, mas não nas condições extras.
--   Todas recusam: visita arquivada (ov_is_filed) ou aprovada (ov_approved_at),
--   OVA arquivado (is_filed) ou excluído (is_deleted).
--   Escopo de clientes: SECURITY DEFINER ignora a RLS restritiva client_scope_all;
--   a RPC repete a regra da policy de orders_visits (fc_scope_is_unrestricted() ou
--   orders.client_id em fc_scope_client_ids()) e devolve 'forbidden' fora do escopo.
--   reject com motivo 99 ("Outro") exige notes.
--
-- COMPATIBILIDADE COM O APK ATUAL: nada aqui recusa os UPDATE diretos que o app
-- de hoje faz em orders_visits_assets / orders_visits. O único trigger novo é o
-- de arquivamento (AFTER, em orders_visits) e ele nunca falha o UPDATE do app:
-- erros internos viram WARNING no log do Postgres e o arquivamento da visita
-- segue como sempre foi.
--
-- Depende de: 20261120_create_ova_processing_logs_and_rejection_reasons.sql
-- Aplicar manualmente no SQL Editor. Idempotente (CREATE OR REPLACE).
-- Reverter: 20261120_create_flow_order_visit_asset_transition_v1_DOWN.sql
-- Verificar: 20261120_flow_order_visit_asset_transition_v1_CHECKS.sql
--
-- ------------------------------------------------------------------------------
-- CONFERIR NO BANCO VIVO (antes de aplicar) — sem acesso ao banco ao escrever.
-- Premissas tiradas de dev/supabase/schema.sql (public de 2026-11-14) e do código:
--
-- (a) A migration da Task 2 já foi aplicada (esperado: 2 tabelas e 3 colunas):
--       SELECT table_name FROM information_schema.tables
--        WHERE table_schema = 'public' AND table_name IN
--          ('cfg_orders_visits_assets_rejection_reasons','orders_visits_assets_processing_logs');
--       SELECT column_name FROM information_schema.columns
--        WHERE table_schema = 'public' AND table_name = 'orders_visits_assets'
--          AND column_name IN ('disapproved_reason_id','filed_user_id','filed_at');
--
-- (b) Colunas de orders_visits usadas (esperado: 16 linhas):
--       SELECT column_name, data_type FROM information_schema.columns
--        WHERE table_schema = 'public' AND table_name = 'orders_visits'
--          AND column_name IN ('o_id','is_deleted','ov_team_leader_id','ov_processing_id',
--            'ov_approved_at','ov_is_filed','ov_ended_at','ov_approved_filed_user_id',
--            'ov_approved_filed_at','ov_assets_amount','ov_assets_draft_amount',
--            'ov_assets_reported_amount','ov_assets_revised_amount',
--            'ov_assets_disapproved_amount','ov_assets_approved_no_filed_amount',
--            'ov_assets_approved_filed_amount');
--
-- (c) orders.contract_id existe e contracts_managers.role usa 'manager'
--     (a RPC compara lower(role) = 'manager', como o app em OrderVisitScreen):
--       SELECT column_name FROM information_schema.columns
--        WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'contract_id';
--       SELECT role, is_deleted, count(*) FROM public.contracts_managers GROUP BY 1, 2;
--
-- (d) fc_has_route_permission(varchar, varchar) existe e devolve TRUE para
--     is_admin_super (o corpo deve ter o "OR ... u.is_admin_super = TRUE"):
--       SELECT pg_get_functiondef('public.fc_has_route_permission(character varying, character varying)'::regprocedure);
--     e as rotas existem e estão disponíveis:
--       SELECT route_key, is_available FROM public.cfg_routes
--        WHERE route_key IN ('orders_visits_processing_review','orders_visits_processing_disapprove');
--
-- (e) page_target das notificações de visita: o app grava 'visit' (chat da visita,
--     visitsService/visitChatService). Conferir o que existe hoje:
--       SELECT type, page_target, count(*) FROM public.users_notifications
--        WHERE ov_id IS NOT NULL GROUP BY 1, 2 ORDER BY 3 DESC;
--     e que users_notifications.id tem default (identity/sequence):
--       SELECT column_default, is_identity FROM information_schema.columns
--        WHERE table_schema = 'public' AND table_name = 'users_notifications' AND column_name = 'id';
--
-- (f) Triggers atuais de orders_visits (nenhum chamado tgr_orders_visits_file_assets;
--     nenhum outro que já arquive os ativos):
--       SELECT tgname, pg_get_triggerdef(oid) FROM pg_trigger
--        WHERE tgrelid = 'public.orders_visits'::regclass AND NOT tgisinternal ORDER BY 1;
--
-- (g) Tipos das colunas de assets restauradas no estorno (casts da RPC:
--     status_id/unit_id/tag_id/tag_sub_id/unit_asset_tag_id bigint,
--     priority_id smallint, status_at timestamp, comments text):
--       SELECT column_name, data_type FROM information_schema.columns
--        WHERE table_schema = 'public' AND table_name = 'assets'
--          AND column_name IN ('status_id','status_at','unit_id','tag_id','tag_sub_id',
--                              'unit_asset_tag_id','priority_id','comments');
--
-- (h) after_unit_asset_tag_id tem DEFAULT 0 no OVA. A RPC trata 0 como "não
--     informado" (NULLIF(after_unit_asset_tag_id, 0)): a coluna não é aplicada
--     ao ativo e não entra em asset_snapshot/asset_applied, como os demais after_*
--     nulos. DIFERE do app atual, que aplica o 0 no ativo (e falha na FK de
--     assets.unit_asset_tag_id -> cfg_units_assets_tags se não existir id 0).
--     Conferir quantos movidos pendentes têm 0 (esses passam a manter a tag atual):
--       SELECT EXISTS (SELECT 1 FROM public.cfg_units_assets_tags WHERE id = 0) AS tem_id_0;
--       SELECT count(*) FROM public.orders_visits_assets
--        WHERE is_moved AND after_unit_asset_tag_id = 0 AND processing_id IN (2, 3);
--
-- (i) Visitas JÁ arquivadas com ativos aprovados ainda não arquivados (o trigger
--     só age daqui para frente; não há backfill):
--       SELECT count(*) FROM public.orders_visits_assets ova
--         JOIN public.orders_visits v ON v.id = ova.ov_id
--        WHERE v.ov_is_filed AND ova.processing_id = 5 AND NOT COALESCE(ova.is_filed, false);
--
-- (j) auth.uid() lê request.jwt.claim.sub / request.jwt.claims (o roteiro
--     _CHECKS simula o usuário assim):
--       SELECT pg_get_functiondef('auth.uid()'::regprocedure);
--
-- (k) Escopo de clientes (20261026_client_scope.sql): os helpers existem, são
--     SECURITY DEFINER e leem auth.uid() (o JWT da requisição vale dentro desta
--     RPC SECURITY DEFINER, pois request.jwt.claims é da sessão); a policy de
--     orders_visits liga visita -> orders.client_id (esperado: 2 funções e a
--     expressão com o_id / client_id):
--       SELECT p.proname, p.prosecdef, pg_get_function_result(p.oid)
--         FROM pg_proc p
--        WHERE p.pronamespace = 'public'::regnamespace
--          AND p.proname IN ('fc_scope_is_unrestricted','fc_scope_client_ids');
--       SELECT polname, pg_get_expr(polqual, polrelid) FROM pg_policy
--        WHERE polrelid = 'public.orders_visits'::regclass AND polname = 'client_scope_all';
--     e o motivo 99 é "Outro" (exige notes):
--       SELECT id, description FROM public.cfg_orders_visits_assets_rejection_reasons WHERE id = 99;
-- ------------------------------------------------------------------------------

BEGIN;

-- ── 1) Contadores de ativos da visita ────────────────────────────────────────
-- Mesma fórmula de syncOrderVisitAssetsProcessing (services/orders/visitsService.ts):
-- TODAS as linhas do ov_id (o app não filtra is_deleted), por processing_id;
-- aprovado "não arquivado" = NOT is_filed (NULL conta como não arquivado).
-- Diferença deliberada: o app não recalcula visita arquivada (return antecipado);
-- aqui recalcula sempre, porque o trigger de arquivamento precisa recontar
-- justamente depois de arquivar. A RPC nunca chega aqui com visita arquivada.
-- Só grava se algum contador mudou (evita disparar à toa os triggers de rateio
-- de serviços/veículos, que reagem a UPDATE OF ov_assets_amount).
CREATE OR REPLACE FUNCTION public.fc_ova_sync_visit_counters(p_ov_id bigint)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF p_ov_id IS NULL THEN
        RETURN;
    END IF;

    UPDATE public.orders_visits v
       SET ov_assets_amount                   = c.total,
           ov_assets_draft_amount             = c.draft,
           ov_assets_reported_amount          = c.reported,
           ov_assets_revised_amount           = c.revised,
           ov_assets_disapproved_amount       = c.disapproved,
           ov_assets_approved_no_filed_amount = c.approved_no_filed,
           ov_assets_approved_filed_amount    = c.approved_filed
      FROM (
            SELECT count(*)::int                                                              AS total,
                   count(*) FILTER (WHERE ova.processing_id = 1)::int                         AS draft,
                   count(*) FILTER (WHERE ova.processing_id = 2)::int                         AS reported,
                   count(*) FILTER (WHERE ova.processing_id = 3)::int                         AS revised,
                   count(*) FILTER (WHERE ova.processing_id = 4)::int                         AS disapproved,
                   count(*) FILTER (WHERE ova.processing_id = 5
                                      AND NOT COALESCE(ova.is_filed, false))::int             AS approved_no_filed,
                   count(*) FILTER (WHERE ova.processing_id = 5
                                      AND COALESCE(ova.is_filed, false))::int                 AS approved_filed
              FROM public.orders_visits_assets ova
             WHERE ova.ov_id = p_ov_id
           ) c
     WHERE v.id = p_ov_id
       AND (v.ov_assets_amount, v.ov_assets_draft_amount, v.ov_assets_reported_amount,
            v.ov_assets_revised_amount, v.ov_assets_disapproved_amount,
            v.ov_assets_approved_no_filed_amount, v.ov_assets_approved_filed_amount)
           IS DISTINCT FROM
           (c.total, c.draft, c.reported, c.revised, c.disapproved,
            c.approved_no_filed, c.approved_filed);
END;
$$;

-- Interna: só as funções SECURITY DEFINER desta migration chamam.
REVOKE ALL ON FUNCTION public.fc_ova_sync_visit_counters(bigint) FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.fc_ova_sync_visit_counters(bigint) IS
'Recalcula os contadores ov_assets_* da visita com a fórmula de syncOrderVisitAssetsProcessing (todas as linhas do ov_id). Interna: usada por flow_order_visit_asset_transition_v1 e pelo trigger de arquivamento.';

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

-- ── 3) Arquivar a visita arquiva os ativos aprovados ─────────────────────────
-- Roda dentro do "Arquivar visita" do APK atual (fileOrderVisit: UPDATE direto
-- em orders_visits). NUNCA falha esse UPDATE: qualquer erro aqui dentro é
-- engolido (RAISE WARNING só escreve no log do Postgres) e a visita é arquivada
-- como antes. ov_approved_filed_user_id/at podem vir nulos (UPDATE antigo):
-- filed_at cai para agora e o log 'file' aceita user_id NULL.
-- Sem recursão: o UPDATE dos contadores não inclui ov_is_filed (o trigger é
-- UPDATE OF ov_is_filed) e o WHEN exige a passagem de não-arquivada para true.
-- SECURITY DEFINER porque authenticated não tem INSERT no log.
CREATE OR REPLACE FUNCTION public.fc_orders_visits_file_assets()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_filed_at timestamp;
BEGIN
    BEGIN
        v_filed_at := COALESCE(NEW.ov_approved_filed_at,
                               TIMEZONE('America/Sao_Paulo', CURRENT_TIMESTAMP));

        WITH filed AS (
            UPDATE public.orders_visits_assets
               SET is_filed      = true,
                   filed_user_id = NEW.ov_approved_filed_user_id,
                   filed_at      = v_filed_at
             WHERE ov_id = NEW.id
               AND processing_id = 5
               AND NOT COALESCE(is_filed, false)
            RETURNING id, ov_id
        )
        INSERT INTO public.orders_visits_assets_processing_logs
               (ova_id, ov_id, action, from_processing_id, to_processing_id, user_id, created_at)
        SELECT f.id, f.ov_id, 'file', 5, 5, NEW.ov_approved_filed_user_id, v_filed_at
          FROM filed f;

        PERFORM public.fc_ova_sync_visit_counters(NEW.id);
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'fc_orders_visits_file_assets: visita % arquivada sem cascata nos ativos: %',
            NEW.id, SQLERRM;
    END;
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.fc_orders_visits_file_assets() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.fc_orders_visits_file_assets() IS
'Trigger: ao arquivar a visita (ov_is_filed passa a true), arquiva os ativos aprovados (processing_id 5) ainda não arquivados, grava log ''file'' por ativo e recalcula os contadores. Nunca falha o UPDATE da visita.';

DROP TRIGGER IF EXISTS tgr_orders_visits_file_assets ON public.orders_visits;
CREATE TRIGGER tgr_orders_visits_file_assets
    AFTER UPDATE OF ov_is_filed ON public.orders_visits
    FOR EACH ROW
    WHEN (NEW.ov_is_filed IS TRUE AND OLD.ov_is_filed IS NOT TRUE)
    EXECUTE FUNCTION public.fc_orders_visits_file_assets();

COMMIT;

NOTIFY pgrst, 'reload schema';
