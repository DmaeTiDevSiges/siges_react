-- ==============================================================================
-- Migration: 20261120_create_ova_edit_sessions.sql
-- Fluxo do relatório do ativo (OVA): sessão de edição da revisão/aprovação.
-- "Revisar"/"Aprovar" abre uma sessão no servidor com uma cópia (snapshot) do
-- relatório; "Cancelar" restaura a cópia; "Confirmar" fecha a sessão e grava no
-- histórico os campos alterados (diferença cópia x atual, calculada aqui).
--   1. orders_visits_assets_edit_sessions                (sessões; RLS só SELECT)
--   2. fc_ova_edit_session_snapshot(bigint)              cópia do relatório (interna)
--   3. fc_ova_edit_session_changed_fields(jsonb, bigint) campos alterados (interna)
--   4. fc_ova_edit_session_photo_refs(jsonb, jsonb)      fotos citadas (interna)
--   5. fc_ova_edit_session_restore(...)                  restaura + fecha + log (interna)
--   6. CREATE OR REPLACE flow_order_visit_asset_transition_v1(jsonb):
--      review/approve exigem session_id de sessão aberta do próprio usuário,
--      fecham a sessão como 'confirmed' e gravam changed_fields; reject com
--      sessão aberta do usuário desfaz as alterações antes (log review_cancelled).
--   7. flow_order_visit_asset_edit_v1(jsonb)             RPC begin / cancel
--
-- GUARDA DO APK ATUAL: o app de hoje muda processing_id com UPDATE direto. Se a
-- etapa atual for diferente da etapa da cópia (snapshot->'ova'->>'processing_id'),
-- a sessão é fechada como 'discarded' SEM restaurar nada e a RPC devolve
-- code 'stale'. O begin também descarta, antes de decidir resume/busy, as
-- sessões abertas de etapa velha. Nada aqui bloqueia os UPDATE diretos do app
-- (sem trigger e sem RLS nova em orders_visits_assets/orders_visits).
--
-- ESCOPO DE CLIENTES: as duas RPCs (transition_v1 e edit_v1, begin e cancel)
-- são SECURITY DEFINER e ignoram a RLS restritiva client_scope_all; logo depois
-- de travar a visita elas repetem a regra da policy de orders_visits
-- (fc_scope_is_unrestricted() ou orders.client_id em fc_scope_client_ids()) e
-- devolvem code 'forbidden' fora do escopo. reject com motivo 99 exige notes.
--
-- RESTAURAÇÃO QUE FALHA: se fc_ova_edit_session_restore der erro (ex.: FK do
-- item (e) apontando para uma linha criada na sessão), o cancel E o reject dessa
-- sessão falham (a RPC devolve erro técnico e nada é desfeito) até a causa ser
-- corrigida — o reject chama a restauração antes de rejeitar. Para destravar sem
-- restaurar (as alterações da revisão ficam como estão), descartar à mão:
--   UPDATE public.orders_visits_assets_edit_sessions
--      SET status = 'discarded',
--          closed_at = timezone('America/Sao_Paulo', now())
--    WHERE id = <session_id> AND status = 'open';
--
-- Depende de: 20261120_create_ova_processing_logs_and_rejection_reasons.sql e
--             20261120_create_flow_order_visit_asset_transition_v1.sql
-- Aplicar manualmente no SQL Editor. Idempotente (IF NOT EXISTS / CREATE OR REPLACE).
-- Reverter: 20261120_create_ova_edit_sessions_DOWN.sql (volta transition_v1 da Task 3)
-- Verificar: 20261120_create_ova_edit_sessions_CHECKS.sql
-- ATENÇÃO: depois desta migration o roteiro 20261120_flow_order_visit_asset_transition_v1_CHECKS.sql
-- falha nos cenários de review/approve sem session_id (comportamento novo, esperado).
-- Rode aquele roteiro ANTES de aplicar esta migration.
--
-- ------------------------------------------------------------------------------
-- CONFERIR NO BANCO VIVO (antes de aplicar) — sem acesso ao banco ao escrever.
-- Premissas tiradas de dev/supabase/schema.sql e das migrations de 20261120:
--
-- (a) As migrations da Task 2 e da Task 3 já foram aplicadas e a tabela nova
--     NÃO existe (esperado: transition_v1 existe; 0 linhas na 2ª consulta):
--       SELECT 'public.flow_order_visit_asset_transition_v1(jsonb)'::regprocedure;
--       SELECT 1 FROM information_schema.tables
--        WHERE table_schema = 'public' AND table_name = 'orders_visits_assets_edit_sessions';
--
-- (b) id é a chave primária (ON CONFLICT (id)) e identity BY DEFAULT (ou default de
--     sequence) nas 3 tabelas restauradas (esperado: PK em id nas 3):
--       SELECT conrelid::regclass, conname, contype, pg_get_constraintdef(oid)
--         FROM pg_constraint
--        WHERE contype IN ('p','u')
--          AND conrelid IN ('public.orders_visits_assets_activities'::regclass,
--                           'public.orders_visits_assets_materials'::regclass,
--                           'public.assets_alerts'::regclass)
--        ORDER BY 1, 2;
--       SELECT table_name, column_name, is_identity, identity_generation, column_default
--         FROM information_schema.columns
--        WHERE table_schema = 'public' AND column_name = 'id'
--          AND table_name IN ('orders_visits_assets_activities','orders_visits_assets_materials','assets_alerts');
--     UNIQUE extra (além do id): a restauração apaga primeiro as linhas criadas na
--     sessão e só depois reinsere/atualiza as da cópia; conferir que nenhuma UNIQUE
--     extra pode colidir com isso.
--
-- (c) Colunas (copiadas de schema.sql; a restauração lê o catálogo, então colunas
--     novas entram sozinhas). Colunas GERADAS ficam de fora (attgenerated). Conferir
--     se há geradas ou de tipo sem operador "=" (json, point, xml), que quebraria a
--     comparação IS DISTINCT FROM (esperado: 0 linhas):
--       SELECT c.relname, a.attname, format_type(a.atttypid, a.atttypmod), a.attgenerated
--         FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
--        WHERE c.relnamespace = 'public'::regnamespace
--          AND c.relname IN ('orders_visits_assets','orders_visits_assets_activities',
--                            'orders_visits_assets_materials','assets_alerts')
--          AND a.attnum > 0 AND NOT a.attisdropped
--          AND (a.attgenerated <> '' OR a.atttypid IN ('json'::regtype, 'point'::regtype, 'xml'::regtype));
--     orders_visits_assets_activities: id, activity_id, ova_id, amount, ov_id, o_id, op_id,
--       version_mode, created_*, updated_*, deleted_*, is_deleted, maintenance_plan_id,
--       img_file_path, img_files_names (jsonb), comments, status, offline_uuid
--       (a checklist do plano mora aqui: linhas com maintenance_plan_id).
--     orders_visits_assets_materials: id, ov_id, asset_id, material_id, amount, value_unit,
--       value_total, discount, version_mode, comments, created_*, updated_*, deleted_*,
--       is_deleted, ova_id, ov_costs_status, offline_uuid
--     assets_alerts: id, asset_id, o_type_id, priority_id, description, is_done, ova_id,
--       created_*, updated_*, is_deleted, deleted_*, o_id
--     orders_visits_assets: listas de fotos before_img_files_names / after_img_files_names
--       (jsonb, array de nomes) com a pasta em before_img_file_path / after_img_file_path.
--
-- (d) Triggers que disparam na restauração (esperado, todos inofensivos: auditoria
--     fc_audit_log, activities_description/activities_searchable, materials
--     value_total/materials_value, total_value, *_img_file_name). Conferir a lista e
--     se algum RECUSA update/insert com data antiga:
--       SELECT tgrelid::regclass, tgname, pg_get_triggerdef(oid) FROM pg_trigger
--        WHERE NOT tgisinternal
--          AND tgrelid IN ('public.orders_visits_assets'::regclass,
--                          'public.orders_visits_assets_activities'::regclass,
--                          'public.orders_visits_assets_materials'::regclass,
--                          'public.assets_alerts'::regclass)
--        ORDER BY 1, 2;
--
-- (e) FKs que apontam para linhas que a restauração pode APAGAR (criadas durante a
--     sessão). FK sem ON DELETE CASCADE/SET NULL faria o cancel falhar (a RPC
--     devolve erro e nada é desfeito):
--       SELECT conrelid::regclass AS tabela, conname, pg_get_constraintdef(oid)
--         FROM pg_constraint
--        WHERE contype = 'f'
--          AND confrelid IN ('public.orders_visits_assets_activities'::regclass,
--                            'public.orders_visits_assets_materials'::regclass,
--                            'public.assets_alerts'::regclass);
--
-- (f) OVERRIDING SYSTEM VALUE: com identity BY DEFAULT não muda nada; reinsere as
--     linhas apagadas com o id original (id já usado: a sequence segue à frente).
--
-- (g) Colunas do OVA que a restauração NÃO toca (etapa/autoria/trava/identidade):
--     id, ov_id, asset_id, processing_id, is_filed, offline_uuid, lock_token e os
--     prefixos reported_*, revised_*, disapproved_*, approved_*, locked_*, filed_*,
--     created_*; nem as derivadas por trigger/rateio (activities_searchable,
--     activities_description, *_value, cart_materials_amount, version_mode,
--     before/after_img_file_name e _thumb) — lista única em
--     fc_ova_edit_session_skipped_column. Conferir os pares de trigger
--     tgr_*_img_file_name_update / tgr_*_img_files_names_update (a lista é a fonte;
--     o nome único é recalculado dela) e se há outra coluna de etapa/autoria/derivada:
--       SELECT column_name FROM information_schema.columns
--        WHERE table_schema = 'public' AND table_name = 'orders_visits_assets'
--        ORDER BY ordinal_position;
--
-- (h) users.name_short / users.name_full existem (nome nas respostas busy/resume).
--
-- (i) Escopo de clientes: fc_scope_is_unrestricted() e fc_scope_client_ids()
--     (20261026_client_scope.sql) existem e a policy client_scope_all de
--     orders_visits usa orders.client_id (mesma checagem das duas RPCs):
--       SELECT p.proname, p.prosecdef, pg_get_function_result(p.oid)
--         FROM pg_proc p
--        WHERE p.pronamespace = 'public'::regnamespace
--          AND p.proname IN ('fc_scope_is_unrestricted','fc_scope_client_ids');
--       SELECT polname, pg_get_expr(polqual, polrelid) FROM pg_policy
--        WHERE polrelid = 'public.orders_visits'::regclass AND polname = 'client_scope_all';
-- ------------------------------------------------------------------------------

BEGIN;

-- ── 1) Sessões de edição ─────────────────────────────────────────────────────
-- snapshot = { ova: to_jsonb(linha do OVA),
--              activities: [linhas de orders_visits_assets_activities do OVA, inclusive is_deleted],
--              materials:  [linhas de orders_visits_assets_materials do OVA],
--              alerts:     [linhas de assets_alerts do asset_id do OVA] }
-- status: open -> confirmed (Confirmar) | cancelled (dono cancelou) |
--         discarded (gestor/admin descartou a de outro, ou a etapa mudou: stale)
CREATE TABLE IF NOT EXISTS public.orders_visits_assets_edit_sessions (
    id             bigserial PRIMARY KEY,
    ova_id         bigint NOT NULL,
    user_id        bigint NOT NULL,
    mode           character varying NOT NULL CHECK (mode IN ('review', 'approval')),
    status         character varying NOT NULL DEFAULT 'open'
                   CHECK (status IN ('open', 'confirmed', 'cancelled', 'discarded')),
    snapshot       jsonb NOT NULL,
    started_at     timestamp NOT NULL DEFAULT TIMEZONE('America/Sao_Paulo', CURRENT_TIMESTAMP),
    closed_at      timestamp NULL,
    closed_user_id bigint NULL
);

-- Uma sessão aberta por relatório.
CREATE UNIQUE INDEX IF NOT EXISTS uq_ova_edit_sessions_open
    ON public.orders_visits_assets_edit_sessions (ova_id)
    WHERE status = 'open';

ALTER TABLE public.orders_visits_assets_edit_sessions ENABLE ROW LEVEL SECURITY;

-- Lê quem enxerga o OVA (mesma regra do histórico). Sem policy de escrita:
-- só as RPCs SECURITY DEFINER gravam.
DROP POLICY IF EXISTS ova_edit_sessions_select
    ON public.orders_visits_assets_edit_sessions;
CREATE POLICY ova_edit_sessions_select
    ON public.orders_visits_assets_edit_sessions
    FOR SELECT TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.orders_visits_assets ova
         WHERE ova.id = orders_visits_assets_edit_sessions.ova_id
    ));

REVOKE ALL ON public.orders_visits_assets_edit_sessions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.orders_visits_assets_edit_sessions TO authenticated;

-- ── 2) Cópia do relatório ────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fc_ova_edit_session_snapshot(p_ova_id bigint)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public
AS $$
    SELECT jsonb_build_object(
               'ova', to_jsonb(ova),
               'activities', COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.id)
                                         FROM public.orders_visits_assets_activities a
                                        WHERE a.ova_id = ova.id), '[]'::jsonb),
               'materials',  COALESCE((SELECT jsonb_agg(to_jsonb(m) ORDER BY m.id)
                                         FROM public.orders_visits_assets_materials m
                                        WHERE m.ova_id = ova.id), '[]'::jsonb),
               'alerts',     COALESCE((SELECT jsonb_agg(to_jsonb(al) ORDER BY al.id)
                                         FROM public.assets_alerts al
                                        WHERE al.asset_id = ova.asset_id
                                           OR al.ova_id = ova.id), '[]'::jsonb))
      FROM public.orders_visits_assets ova
     WHERE ova.id = p_ova_id
$$;

REVOKE ALL ON FUNCTION public.fc_ova_edit_session_snapshot(bigint) FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.fc_ova_edit_session_snapshot(bigint) IS
'Cópia do relatório do ativo para a sessão de edição: OVA, atividades (inclusive excluídas), materiais e alertas do ativo/do OVA. Interna.';

-- ── 2b) Colunas do OVA que a sessão NÃO restaura nem conta como alteradas ────
-- Uma lista só, usada pela restauração e pelo changed_fields:
--   identidade/etapa/autoria/trava: id, ov_id, asset_id, processing_id, is_filed,
--     offline_uuid, lock_token e prefixos reported_/revised_/disapproved_/
--     approved_/locked_/filed_/created_;
--   derivadas por trigger/rateio: activities_searchable, activities_description,
--     materials_value, services_value, vehicles_value, total_value,
--     cart_materials_amount, version_mode, before/after_img_file_name(_thumb).
--     ATENÇÃO *_img_file_name: os triggers tgr_*_img_files_names_update reescrevem
--     a LISTA (files_names := [file_name]) quando file_name muda; restaurar o nome
--     único estragaria a lista. A lista é restaurada e o trigger
--     tgr_*_img_file_name_update recalcula o nome único a partir dela.
CREATE OR REPLACE FUNCTION public.fc_ova_edit_session_skipped_column(p_col text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
    SELECT p_col = ANY (ARRAY[
               'id', 'ov_id', 'asset_id', 'processing_id', 'is_filed', 'offline_uuid', 'lock_token',
               'activities_searchable', 'activities_description',
               'materials_value', 'services_value', 'vehicles_value', 'total_value',
               'cart_materials_amount', 'version_mode',
               'before_img_file_name', 'after_img_file_name',
               'before_img_file_name_thumb', 'after_img_file_name_thumb'])
        OR p_col LIKE ANY (ARRAY['reported\_%', 'revised\_%', 'disapproved\_%', 'approved\_%',
                                 'locked\_%', 'filed\_%', 'created\_%'])
$$;

REVOKE ALL ON FUNCTION public.fc_ova_edit_session_skipped_column(text) FROM PUBLIC, anon, authenticated;

-- ── 3) Campos alterados (cópia x atual) ──────────────────────────────────────
-- Chaves do OVA cujo valor mudou (jsonb IS DISTINCT FROM), sem as colunas de
-- etapa/autoria/trava/identidade e sem as derivadas por trigger ou de controle
-- (updated_*, activities_*, *_value, cart_materials_amount, *_img_file_name*,
-- version_mode); + 'activities'/'materials'/'alerts' quando o conjunto de linhas
-- mudou (comparado sem updated_at/updated_user_id). Ordem: chaves do OVA em
-- ordem alfabética, depois activities, materials, alerts.
CREATE OR REPLACE FUNCTION public.fc_ova_edit_session_changed_fields(p_snapshot jsonb, p_ova_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
    v_cur      jsonb;
    v_asset_id bigint;
    v_fields   text[];
    v_row_skip text[] := ARRAY['updated_at', 'updated_user_id'];
    v_snap_ova jsonb := COALESCE(p_snapshot->'ova', '{}'::jsonb);
BEGIN
    SELECT to_jsonb(ova), ova.asset_id INTO v_cur, v_asset_id
      FROM public.orders_visits_assets ova
     WHERE ova.id = p_ova_id;

    SELECT COALESCE(array_agg(keys.k ORDER BY keys.k), ARRAY[]::text[]) INTO v_fields
      FROM (SELECT jsonb_object_keys(COALESCE(v_cur, '{}'::jsonb)) AS k
            UNION
            SELECT jsonb_object_keys(v_snap_ova)) keys
     WHERE NOT public.fc_ova_edit_session_skipped_column(keys.k)
       AND keys.k NOT LIKE 'updated\_%'
       AND (v_cur -> keys.k) IS DISTINCT FROM (v_snap_ova -> keys.k);

    IF (SELECT COALESCE(jsonb_agg(e - v_row_skip ORDER BY (e->>'id')::bigint), '[]'::jsonb)
          FROM jsonb_array_elements(COALESCE(p_snapshot->'activities', '[]'::jsonb)) e)
       IS DISTINCT FROM
       (SELECT COALESCE(jsonb_agg(to_jsonb(a) - v_row_skip ORDER BY a.id), '[]'::jsonb)
          FROM public.orders_visits_assets_activities a WHERE a.ova_id = p_ova_id) THEN
        v_fields := v_fields || 'activities'::text;
    END IF;

    IF (SELECT COALESCE(jsonb_agg(e - v_row_skip ORDER BY (e->>'id')::bigint), '[]'::jsonb)
          FROM jsonb_array_elements(COALESCE(p_snapshot->'materials', '[]'::jsonb)) e)
       IS DISTINCT FROM
       (SELECT COALESCE(jsonb_agg(to_jsonb(m) - v_row_skip ORDER BY m.id), '[]'::jsonb)
          FROM public.orders_visits_assets_materials m WHERE m.ova_id = p_ova_id) THEN
        v_fields := v_fields || 'materials'::text;
    END IF;

    -- Alertas: só os deste OVA (ova_id), sem o_id (ligado à OS por outro fluxo).
    IF (SELECT COALESCE(jsonb_agg(e - v_row_skip - 'o_id'::text ORDER BY (e->>'id')::bigint), '[]'::jsonb)
          FROM jsonb_array_elements(COALESCE(p_snapshot->'alerts', '[]'::jsonb)) e
         WHERE e->>'ova_id' = p_ova_id::text)
       IS DISTINCT FROM
       (SELECT COALESCE(jsonb_agg(to_jsonb(al) - v_row_skip - 'o_id'::text ORDER BY al.id), '[]'::jsonb)
          FROM public.assets_alerts al WHERE al.ova_id = p_ova_id) THEN
        v_fields := v_fields || 'alerts'::text;
    END IF;

    RETURN to_jsonb(v_fields);
END;
$$;

REVOKE ALL ON FUNCTION public.fc_ova_edit_session_changed_fields(jsonb, bigint) FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.fc_ova_edit_session_changed_fields(jsonb, bigint) IS
'Campos do relatório do ativo alterados desde a cópia da sessão (chaves do OVA + activities/materials/alerts). Interna.';

-- ── 4) Fotos citadas por um OVA + atividades (pasta, nome) ───────────────────
-- OVA: before/after_img_files_names na pasta before/after_img_file_path.
-- Checklist: img_files_names de cada atividade na pasta img_file_path (sem pasta:
-- checklist/{ova_id}/{activity_id}, o mesmo padrão do app).
CREATE OR REPLACE FUNCTION public.fc_ova_edit_session_photo_refs(p_ova jsonb, p_activities jsonb)
RETURNS TABLE (folder text, name text)
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
    SELECT p_ova->>'before_img_file_path', n
      FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(p_ova->'before_img_files_names') = 'array'
                                          THEN p_ova->'before_img_files_names' ELSE '[]'::jsonb END) n
    UNION
    SELECT p_ova->>'after_img_file_path', n
      FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(p_ova->'after_img_files_names') = 'array'
                                          THEN p_ova->'after_img_files_names' ELSE '[]'::jsonb END) n
    UNION
    SELECT COALESCE(NULLIF(a->>'img_file_path', ''),
                    'checklist/' || (a->>'ova_id') || '/' || (a->>'activity_id')), n
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_activities) = 'array'
                                     THEN p_activities ELSE '[]'::jsonb END) a,
           jsonb_array_elements_text(CASE WHEN jsonb_typeof(a->'img_files_names') = 'array'
                                          THEN a->'img_files_names' ELSE '[]'::jsonb END) n
$$;

REVOKE ALL ON FUNCTION public.fc_ova_edit_session_photo_refs(jsonb, jsonb) FROM PUBLIC, anon, authenticated;

-- ── 5) Restaura a cópia, fecha a sessão e grava o log ────────────────────────
-- Quem chama já travou visita -> OVA -> sessão e já conferiu a guarda 'stale'.
-- Ordem: 1) changed_fields e fotos órfãs (antes de mexer); 2) OVA (UPDATE ...
-- FROM jsonb_populate_record, só as colunas presentes na cópia, sem
-- etapa/autoria/trava/identidade); 3) atividades, materiais e alertas: apaga as
-- linhas criadas na sessão (ova_id deste OVA e id fora da cópia) e depois
-- INSERT ... ON CONFLICT (id) DO UPDATE com as linhas da cópia (só grava as que
-- mudaram, para não disparar trigger/auditoria à toa); 4) fecha a sessão;
-- 5) log 'review_cancelled'. As triggers das tabelas filhas recalculam os
-- campos derivados do OVA depois da restauração.
-- Retorno: { changed_fields: [...], orphan_photos: [{ folder, names: [...] }] }
-- orphan_photos = fotos nas listas atuais que não estão na cópia (a limpeza do
-- R2 é de quem chama; o script de limpeza recolhe as que sobrarem).
CREATE OR REPLACE FUNCTION public.fc_ova_edit_session_restore(
    p_session_id bigint, p_user_id bigint, p_status character varying, p_notes text)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_now      timestamp := TIMEZONE('America/Sao_Paulo', CURRENT_TIMESTAMP);
    v_session  public.orders_visits_assets_edit_sessions%ROWTYPE;
    v_ova      public.orders_visits_assets%ROWTYPE;
    v_snap     jsonb;
    v_changed  jsonb;
    v_orphans  jsonb;
    v_cur_acts jsonb;
    v_set      text;
    v_cols     text;
    v_cmp_t    text;
    v_cmp_s    text;
    v_tbl      text;
    v_rows     jsonb;
BEGIN
    SELECT * INTO v_session FROM public.orders_visits_assets_edit_sessions WHERE id = p_session_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Sessão de edição % não encontrada', p_session_id;
    END IF;
    v_snap := v_session.snapshot;

    SELECT * INTO v_ova FROM public.orders_visits_assets WHERE id = v_session.ova_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Relatório do ativo % não encontrado', v_session.ova_id;
    END IF;

    -- 1. O que mudou e fotos órfãs
    v_changed := public.fc_ova_edit_session_changed_fields(v_snap, v_ova.id);

    SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) INTO v_cur_acts
      FROM public.orders_visits_assets_activities a WHERE a.ova_id = v_ova.id;

    SELECT COALESCE(jsonb_agg(jsonb_build_object('folder', g.folder, 'names', g.names) ORDER BY g.folder), '[]'::jsonb)
      INTO v_orphans
      FROM (SELECT o.folder, jsonb_agg(o.name ORDER BY o.name) AS names
              FROM (SELECT r.folder, r.name FROM public.fc_ova_edit_session_photo_refs(to_jsonb(v_ova), v_cur_acts) r
                    EXCEPT
                    SELECT r.folder, r.name FROM public.fc_ova_edit_session_photo_refs(v_snap->'ova', v_snap->'activities') r) o
             WHERE o.folder IS NOT NULL AND o.folder <> '' AND o.name IS NOT NULL AND o.name <> ''
             GROUP BY o.folder) g;

    -- 2. OVA (só colunas presentes na cópia; nunca etapa/autoria/trava/identidade
    --    nem derivadas: fc_ova_edit_session_skipped_column)
    SELECT string_agg(format('%I = s.%I', a.attname, a.attname), ', ' ORDER BY a.attnum),
           string_agg(format('t.%I', a.attname), ', ' ORDER BY a.attnum),
           string_agg(format('s.%I', a.attname), ', ' ORDER BY a.attnum)
      INTO v_set, v_cmp_t, v_cmp_s
      FROM pg_attribute a
     WHERE a.attrelid = 'public.orders_visits_assets'::regclass
       AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = ''
       AND (v_snap->'ova') ? a.attname::text
       AND NOT public.fc_ova_edit_session_skipped_column(a.attname::text);

    IF v_set IS NOT NULL THEN
        EXECUTE format(
            'UPDATE public.orders_visits_assets t SET %s
               FROM jsonb_populate_record(NULL::public.orders_visits_assets, $1) s
              WHERE t.id = $2 AND ROW(%s) IS DISTINCT FROM ROW(%s)',
            v_set, v_cmp_t, v_cmp_s)
        USING v_snap->'ova', v_ova.id;
    END IF;

    -- 3. Atividades, materiais e alertas (apaga só linhas com ova_id deste OVA).
    --    Alertas: só os deste OVA (ova_id na cópia OU agora); os de outras
    --    visitas do mesmo ativo não são tocados, e o_id (ligado à OS por
    --    linkAlertsToOrder) nunca é restaurado num UPDATE.
    FOR v_tbl, v_rows IN
        SELECT x.tbl, COALESCE(x.rows_json, '[]'::jsonb)
          FROM (VALUES ('orders_visits_assets_activities'::text, v_snap->'activities'),
                       ('orders_visits_assets_materials'::text,  v_snap->'materials'),
                       ('assets_alerts'::text,
                        (SELECT COALESCE(jsonb_agg(e ORDER BY (e->>'id')::bigint), '[]'::jsonb)
                           FROM jsonb_array_elements(COALESCE(v_snap->'alerts', '[]'::jsonb)) e
                          WHERE e->>'ova_id' = v_ova.id::text
                             OR EXISTS (SELECT 1 FROM public.assets_alerts al
                                         WHERE al.id = (e->>'id')::bigint AND al.ova_id = v_ova.id))
                       )) AS x(tbl, rows_json)
    LOOP
        EXECUTE format(
            'DELETE FROM public.%I t
              WHERE t.ova_id = $1
                AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements($2) e
                                 WHERE (e->>''id'')::bigint = t.id)',
            v_tbl)
        USING v_ova.id, v_rows;

        CONTINUE WHEN jsonb_array_length(v_rows) = 0;

        -- Colunas da tabela presentes na cópia (sem geradas). No UPDATE (linha que
        -- ainda existe) ficam de fora o id e, nos alertas, o o_id.
        SELECT string_agg(format('%I', a.attname), ', ' ORDER BY a.attnum),
               string_agg(format('%I = EXCLUDED.%I', a.attname, a.attname), ', ' ORDER BY a.attnum)
                   FILTER (WHERE a.attname::text <> 'id' AND NOT (v_tbl = 'assets_alerts' AND a.attname::text = 'o_id')),
               string_agg(format('t.%I', a.attname), ', ' ORDER BY a.attnum)
                   FILTER (WHERE a.attname::text <> 'id' AND NOT (v_tbl = 'assets_alerts' AND a.attname::text = 'o_id')),
               string_agg(format('EXCLUDED.%I', a.attname), ', ' ORDER BY a.attnum)
                   FILTER (WHERE a.attname::text <> 'id' AND NOT (v_tbl = 'assets_alerts' AND a.attname::text = 'o_id'))
          INTO v_cols, v_set, v_cmp_t, v_cmp_s
          FROM pg_attribute a
         WHERE a.attrelid = format('public.%I', v_tbl)::regclass
           AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = ''
           AND EXISTS (SELECT 1 FROM jsonb_array_elements(v_rows) e WHERE e ? a.attname::text);

        EXECUTE format(
            'INSERT INTO public.%1$I AS t (%2$s) OVERRIDING SYSTEM VALUE
             SELECT %2$s FROM jsonb_populate_recordset(NULL::public.%1$I, $1)
             ON CONFLICT (id) DO UPDATE SET %3$s
             WHERE ROW(%4$s) IS DISTINCT FROM ROW(%5$s)',
            v_tbl, v_cols, v_set, v_cmp_t, v_cmp_s)
        USING v_rows;
    END LOOP;

    -- 4. Fecha a sessão
    UPDATE public.orders_visits_assets_edit_sessions
       SET status = p_status, closed_at = v_now, closed_user_id = p_user_id
     WHERE id = v_session.id;

    -- 5. Histórico (a etapa não muda)
    INSERT INTO public.orders_visits_assets_processing_logs
           (ova_id, ov_id, action, from_processing_id, to_processing_id, user_id,
            notes, changed_fields, created_at)
    VALUES (v_ova.id, v_ova.ov_id, 'review_cancelled', v_ova.processing_id, v_ova.processing_id,
            p_user_id, p_notes, v_changed, v_now);

    RETURN jsonb_build_object('changed_fields', v_changed, 'orphan_photos', v_orphans);
END;
$$;

REVOKE ALL ON FUNCTION public.fc_ova_edit_session_restore(bigint, bigint, character varying, text) FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.fc_ova_edit_session_restore(bigint, bigint, character varying, text) IS
'Restaura a cópia da sessão de edição (OVA sem etapa/autoria/trava; atividades, materiais e alertas), fecha a sessão com p_status e grava o log review_cancelled. Devolve changed_fields e orphan_photos. Interna: quem chama trava visita -> OVA -> sessão e confere a guarda stale.';

-- ── 6) RPC de transição (versão da sessão de edição) ───────────────────────
-- Mesmo corpo da Task 3 (20261120_create_flow_order_visit_asset_transition_v1.sql)
-- com a sessão de edição: review/approve exigem session_id (sessão aberta do
-- próprio usuário para o OVA), fecham a sessão como confirmed e gravam
-- changed_fields; reject com sessão aberta do usuário desfaz as alterações antes.
-- Payload: { ova_id: bigint, action: text, expected_from: smallint,
--            notes?: text, reason_id?: smallint, client_uuid?: uuid,
--            session_id?: bigint (obrigatório em review/approve) }
-- Retorno: { success, message, code?: 'conflict'|'forbidden'|'invalid'|'stale', processing_id? }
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
    v_session_id   bigint;
    v_session      public.orders_visits_assets_edit_sessions%ROWTYPE;
    v_changed      jsonb;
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
        v_session_id  := NULLIF(payload->>'session_id', '')::bigint;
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

    -- 3b. Sessão de edição (review/approve): trava a sessão depois do OVA.
    -- Etapa da cópia diferente da atual (o APK mudou a etapa por fora): a sessão
    -- é encerrada como discarded, nada é restaurado e a resposta é 'stale'.
    IF v_action IN ('review', 'approve') THEN
        IF v_session_id IS NOT NULL THEN
            SELECT * INTO v_session
              FROM public.orders_visits_assets_edit_sessions s
             WHERE s.id = v_session_id
               AND s.ova_id = v_ova.id
               AND s.user_id = v_user_id
               AND s.status = 'open'
               FOR UPDATE;
        END IF;
        IF v_session.id IS NULL THEN
            RETURN jsonb_build_object('success', false, 'code', 'invalid',
                'message', 'Abra a revisão novamente.');
        END IF;
        IF (v_session.snapshot->'ova'->>'processing_id') IS DISTINCT FROM v_ova.processing_id::text THEN
            UPDATE public.orders_visits_assets_edit_sessions
               SET status = 'discarded', closed_at = v_now, closed_user_id = v_user_id
             WHERE id = v_session.id;
            RETURN jsonb_build_object('success', false, 'code', 'stale',
                'message', 'O relatório mudou de etapa enquanto a revisão estava aberta; as alterações da revisão foram mantidas e a revisão foi encerrada.');
        END IF;
    END IF;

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
    -- Campos alterados na sessão (cópia x atual), antes de mudar a etapa.
    IF v_action IN ('review', 'approve') THEN
        v_changed := public.fc_ova_edit_session_changed_fields(v_session.snapshot, v_ova.id);
    END IF;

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
        -- Rejeitar não guarda as alterações da revisão: com sessão aberta do
        -- usuário, desfaz antes (log review_cancelled). Sessão de etapa velha:
        -- só encerra (discarded), sem restaurar.
        SELECT * INTO v_session
          FROM public.orders_visits_assets_edit_sessions s
         WHERE s.ova_id = v_ova.id AND s.user_id = v_user_id AND s.status = 'open'
           FOR UPDATE;
        IF v_session.id IS NOT NULL THEN
            IF (v_session.snapshot->'ova'->>'processing_id') IS DISTINCT FROM v_ova.processing_id::text THEN
                UPDATE public.orders_visits_assets_edit_sessions
                   SET status = 'discarded', closed_at = v_now, closed_user_id = v_user_id
                 WHERE id = v_session.id;
            ELSE
                PERFORM public.fc_ova_edit_session_restore(v_session.id, v_user_id, 'cancelled', NULL);
            END IF;
        END IF;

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

    -- Confirmar revisão/aprovação fecha a sessão.
    IF v_action IN ('review', 'approve') THEN
        UPDATE public.orders_visits_assets_edit_sessions
           SET status = 'confirmed', closed_at = v_now, closed_user_id = v_user_id
         WHERE id = v_session.id;
    END IF;

    -- 7. Histórico + contadores
    INSERT INTO public.orders_visits_assets_processing_logs
           (ova_id, ov_id, action, from_processing_id, to_processing_id, user_id,
            notes, reason_id, changed_fields, asset_snapshot, asset_applied,
            client_uuid, created_at)
    VALUES (v_ova.id, v_ova.ov_id, v_action, v_from, v_to, v_user_id,
            v_notes, CASE WHEN v_action = 'reject' THEN v_reason_id END, v_changed,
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
'Flow: ova-transition v1.1.0 — Muda a etapa (processing_id) do relatório do ativo: report, revert_draft, review, reject, approve (aplica movimentação com asset_snapshot), reopen (restaura o snapshot). Confere expected_from (conflict), papel (forbidden) e condições (invalid); idempotente por client_uuid; grava orders_visits_assets_processing_logs e recalcula os contadores da visita. v1.1: review/approve exigem session_id (sessão de edição aberta do próprio usuário), fecham a sessão e gravam changed_fields; reject desfaz a sessão aberta; etapa mudada por fora -> stale.';

-- ── 7) RPC da sessão de edição ───────────────────────────────────────────────
-- Payload: { op: 'begin' | 'cancel', ova_id: bigint, mode?: 'review'|'approval', session_id?: bigint }
-- Retorno: { success, message, code?, session?: { id, user_id, user_name, mode, started_at },
--            orphan_photos?: [{ folder, names: [...] }], changed_fields? }
--   begin  -> success true (nova, sem code) | success true + code 'resume' (do mesmo
--             usuário) | success false + code 'busy' (de outro usuário, com session)
--   cancel -> success true + orphan_photos | code 'stale' (etapa mudou: sessão
--             'discarded', nada restaurado)
--   recusas: 'forbidden' (sem papel), 'invalid' (dados/etapa), 'conflict' (corrida
--   no begin); sem code = erro técnico.
-- Papéis do begin = os de review/approve da tabela de transições:
--   review   -> orders_visits_processing_review (view)
--   approval -> gestor do contrato
--   is_admin_super passa nos dois. Etapa 2 ou 3; visita não aprovada/arquivada;
--   OVA não arquivado/excluído.
-- cancel: dono da sessão ('cancelled'), gestor do contrato ou is_admin_super
--   ('discarded' quando a sessão é de outro).
-- Travas: VISITA -> OVA -> SESSÃO (mesma ordem da transition_v1).
CREATE OR REPLACE FUNCTION public.flow_order_visit_asset_edit_v1(payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_now         timestamp := TIMEZONE('America/Sao_Paulo', CURRENT_TIMESTAMP);
    v_user_id     bigint;
    v_user_name   text;
    v_is_admin    boolean;
    v_op          text;
    v_ova_id      bigint;
    v_mode        text;
    v_session_id  bigint;
    v_ov_id       bigint;
    v_visit       public.orders_visits%ROWTYPE;
    v_ova         public.orders_visits_assets%ROWTYPE;
    v_session     public.orders_visits_assets_edit_sessions%ROWTYPE;
    v_contract_id bigint;
    v_is_manager  boolean;
    v_owner_name  text;
    v_is_owner    boolean;
    v_restored    jsonb;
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
        v_op         := NULLIF(btrim(payload->>'op'), '');
        v_ova_id     := NULLIF(payload->>'ova_id', '')::bigint;
        v_mode       := NULLIF(btrim(payload->>'mode'), '');
        v_session_id := NULLIF(payload->>'session_id', '')::bigint;
    EXCEPTION WHEN OTHERS THEN
        RETURN jsonb_build_object('success', false, 'code', 'invalid',
            'message', 'Parâmetros inválidos.');
    END;

    IF v_op IS NULL OR v_ova_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'code', 'invalid',
            'message', 'Parâmetros inválidos: informe op e ova_id.');
    END IF;

    IF v_op NOT IN ('begin', 'cancel') THEN
        RETURN jsonb_build_object('success', false, 'code', 'invalid',
            'message', 'Operação inválida.');
    END IF;

    IF v_op = 'begin' AND (v_mode IS NULL OR v_mode NOT IN ('review', 'approval')) THEN
        RETURN jsonb_build_object('success', false, 'code', 'invalid',
            'message', 'Modo inválido: use review ou approval.');
    END IF;

    IF v_op = 'cancel' AND v_session_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'code', 'invalid',
            'message', 'Parâmetros inválidos: informe session_id.');
    END IF;

    -- 2. Travas: visita -> OVA (o ov_id é lido sem trava antes; não muda)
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

    SELECT o.contract_id INTO v_contract_id
      FROM public.orders o
     WHERE o.id = v_visit.o_id;

    v_is_manager := v_contract_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.contracts_managers m
         WHERE m.contract_id = v_contract_id
           AND m.manager_id  = v_user_id
           AND lower(m.role) = 'manager'
           AND COALESCE(m.is_deleted, false) = false
    );

    IF v_op = 'begin' THEN
        -- 3. Mesmas condições de review/approve
        IF COALESCE(v_visit.ov_is_filed, false) OR v_visit.ov_approved_at IS NOT NULL THEN
            RETURN jsonb_build_object('success', false, 'code', 'invalid',
                'message', 'Visita aprovada ou arquivada: o relatório do ativo não pode ser revisado.');
        END IF;

        IF COALESCE(v_ova.is_filed, false) THEN
            RETURN jsonb_build_object('success', false, 'code', 'invalid',
                'message', 'Relatório do ativo arquivado não pode ser revisado.');
        END IF;

        IF v_ova.processing_id IS NULL OR v_ova.processing_id NOT IN (2, 3) THEN
            RETURN jsonb_build_object('success', false, 'code', 'invalid',
                'message', 'A revisão só pode ser aberta com o relatório Reportado ou Revisado.');
        END IF;

        IF v_mode = 'review' THEN
            IF NOT v_is_admin
               AND NOT public.fc_has_route_permission('orders_visits_processing_review', 'view') THEN
                RETURN jsonb_build_object('success', false, 'code', 'forbidden',
                    'message', 'Você não tem permissão para revisar o relatório do ativo.');
            END IF;
        ELSE
            IF NOT v_is_admin AND NOT v_is_manager THEN
                RETURN jsonb_build_object('success', false, 'code', 'forbidden',
                    'message', 'Só o gestor do contrato pode aprovar o relatório do ativo.');
            END IF;
        END IF;

        -- 4. Sessões abertas de etapa velha (o APK mudou a etapa): encerradas sem restaurar
        UPDATE public.orders_visits_assets_edit_sessions
           SET status = 'discarded', closed_at = v_now, closed_user_id = v_user_id
         WHERE ova_id = v_ova.id
           AND status = 'open'
           AND (snapshot->'ova'->>'processing_id') IS DISTINCT FROM v_ova.processing_id::text;

        -- 5. Já existe sessão aberta?
        SELECT * INTO v_session
          FROM public.orders_visits_assets_edit_sessions
         WHERE ova_id = v_ova.id AND status = 'open'
           FOR UPDATE;

        IF FOUND THEN
            SELECT COALESCE(NULLIF(u.name_short, ''), u.name_full) INTO v_owner_name
              FROM public.users u WHERE u.id = v_session.user_id;

            IF v_session.user_id = v_user_id THEN
                RETURN jsonb_build_object('success', true, 'code', 'resume',
                    'message', 'Você tem uma revisão em andamento.',
                    'session', jsonb_build_object('id', v_session.id, 'user_id', v_session.user_id,
                        'user_name', v_owner_name, 'mode', v_session.mode, 'started_at', v_session.started_at));
            END IF;

            RETURN jsonb_build_object('success', false, 'code', 'busy',
                'message', 'Em revisão por ' || COALESCE(v_owner_name, 'outro usuário') || '.',
                'session', jsonb_build_object('id', v_session.id, 'user_id', v_session.user_id,
                    'user_name', v_owner_name, 'mode', v_session.mode, 'started_at', v_session.started_at));
        END IF;

        -- 6. Nova sessão com a cópia do relatório
        INSERT INTO public.orders_visits_assets_edit_sessions
               (ova_id, user_id, mode, status, snapshot, started_at)
        VALUES (v_ova.id, v_user_id, v_mode, 'open',
                public.fc_ova_edit_session_snapshot(v_ova.id), v_now)
        RETURNING * INTO v_session;

        RETURN jsonb_build_object('success', true, 'message', 'Revisão aberta.',
            'session', jsonb_build_object('id', v_session.id, 'user_id', v_session.user_id,
                'user_name', v_user_name, 'mode', v_session.mode, 'started_at', v_session.started_at));
    END IF;

    -- ── cancel ──
    SELECT * INTO v_session
      FROM public.orders_visits_assets_edit_sessions
     WHERE id = v_session_id AND ova_id = v_ova.id
       FOR UPDATE;

    IF NOT FOUND OR v_session.status <> 'open' THEN
        RETURN jsonb_build_object('success', false, 'code', 'invalid',
            'message', 'Esta revisão já foi encerrada.');
    END IF;

    v_is_owner := v_session.user_id = v_user_id;
    IF NOT v_is_owner AND NOT v_is_admin AND NOT v_is_manager THEN
        RETURN jsonb_build_object('success', false, 'code', 'forbidden',
            'message', 'Só quem abriu a revisão, o gestor do contrato ou o administrador pode descartá-la.');
    END IF;

    -- Guarda do APK atual: a etapa mudou por fora (ou a visita/OVA foi aprovada ou
    -- arquivada) -> encerra sem restaurar nada.
    IF (v_session.snapshot->'ova'->>'processing_id') IS DISTINCT FROM v_ova.processing_id::text
       OR COALESCE(v_visit.ov_is_filed, false) OR v_visit.ov_approved_at IS NOT NULL
       OR COALESCE(v_ova.is_filed, false) THEN
        UPDATE public.orders_visits_assets_edit_sessions
           SET status = 'discarded', closed_at = v_now, closed_user_id = v_user_id
         WHERE id = v_session.id;
        RETURN jsonb_build_object('success', false, 'code', 'stale',
            'message', 'O relatório mudou de etapa enquanto a revisão estava aberta; as alterações da revisão foram mantidas e a revisão foi encerrada.');
    END IF;

    IF NOT v_is_owner THEN
        SELECT COALESCE(NULLIF(u.name_short, ''), u.name_full) INTO v_owner_name
          FROM public.users u WHERE u.id = v_session.user_id;
    END IF;

    v_restored := public.fc_ova_edit_session_restore(
        v_session.id, v_user_id,
        CASE WHEN v_is_owner THEN 'cancelled' ELSE 'discarded' END,
        CASE WHEN v_is_owner THEN NULL
             ELSE 'Revisão de ' || COALESCE(v_owner_name, 'outro usuário') || ' descartada.' END);

    RETURN jsonb_build_object('success', true,
        'message', CASE WHEN v_is_owner THEN 'Alterações da revisão desfeitas.'
                        ELSE 'Revisão descartada.' END,
        'changed_fields', v_restored->'changed_fields',
        'orphan_photos', COALESCE(v_restored->'orphan_photos', '[]'::jsonb));

EXCEPTION
    WHEN unique_violation THEN
        -- Dois begin ao mesmo tempo passaram pela checagem (uq_ova_edit_sessions_open):
        -- nada desta chamada ficou gravado; a tela recarrega e tenta de novo.
        RETURN jsonb_build_object('success', false, 'code', 'conflict',
            'message', 'Outra revisão foi aberta ao mesmo tempo. Tente novamente.');
    WHEN OTHERS THEN
        RETURN jsonb_build_object('success', false,
            'message', 'Erro na revisão do relatório do ativo: ' || SQLERRM);
END;
$$;

REVOKE ALL ON FUNCTION public.flow_order_visit_asset_edit_v1(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.flow_order_visit_asset_edit_v1(jsonb) TO authenticated;

COMMENT ON FUNCTION public.flow_order_visit_asset_edit_v1(jsonb) IS
'Flow: ova-edit-session v1.0.0 — Sessão de edição da revisão/aprovação do relatório do ativo. begin: abre (cópia do relatório), devolve resume (mesmo usuário) ou busy (outro). cancel: restaura a cópia (OVA sem etapa/autoria/trava; atividades, materiais, alertas), devolve orphan_photos e grava log review_cancelled. Etapa mudada por fora (APK) -> stale, sessão discarded sem restaurar.';

COMMIT;

NOTIFY pgrst, 'reload schema';
