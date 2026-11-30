-- =============================================================================
-- ROTEIRO DE VERIFICAÇÃO MANUAL — sessão de edição do relatório do ativo
--   flow_order_visit_asset_edit_v1 (begin / cancel)
--   + flow_order_visit_asset_transition_v1 (review/approve exigem a sessão;
--     reject desfaz a sessão aberta; guarda 'stale' do APK antigo)
-- Migration: 20261120_create_ova_edit_sessions.sql
--
-- COMO RODAR (SQL Editor do Supabase, como postgres):
--   1. Aplicar antes, nesta ordem:
--        20261120_create_ova_processing_logs_and_rejection_reasons.sql
--        20261120_create_flow_order_visit_asset_transition_v1.sql
--        20261120_create_ova_edit_sessions.sql
--      ATENÇÃO: depois da migration da sessão, o roteiro
--      20261120_flow_order_visit_asset_transition_v1_CHECKS.sql deixa de passar
--      nos cenários de review/approve (T08, T09, T16, T21...), porque agora eles
--      exigem session_id. Rode aquele roteiro ANTES de aplicar esta migration.
--   2. Preencher os <PLACEHOLDERS> do bloco 0 (ids e uuids reais).
--   3. Rodar o arquivo INTEIRO de uma vez. Ele abre BEGIN e termina em ROLLBACK
--      (o último bloco termina com erro DE PROPÓSITO, ver o fim do arquivo):
--      nada fica gravado (sessões, logs, alterações de teste, notificação).
--   4. O SELECT final lista uma linha por cenário: ok = true em TODAS. Se alguma
--      vier false, "detalhe" traz o retorno da RPC.
--   5. Se o SQL Editor responder 'current transaction is aborted', rode `ROLLBACK;`.
--
-- Usuário simulado: igual ao roteiro da Task 3 (pg_temp.as_user grava
-- request.jwt.claim.sub / request.jwt.claims, que auth.uid() lê).
--
-- ESCOLHA DOS DADOS (bloco 0):
--   ova      : relatório de ativo (orders_visits_assets.id) NÃO excluído, de uma
--              visita com OS que tenha contract_id. O ativo do OVA deve existir.
--   admin    : usuário is_admin_super = true.
--   manager  : NÃO admin. O roteiro o torna gestor ('manager') do contrato.
--   reviewer : NÃO admin, COM orders_visits_processing_review (view), não gestor.
--   plain    : NÃO admin, SEM orders_visits_processing_review, não gestor.
--   leader   : NÃO admin (vira reported_user_id do OVA, para conferir autoria intacta).
--   outsider : NÃO is_admin e NÃO is_admin_super, com escopo de clientes que NÃO
--              inclui o cliente da OS da visita (cfg_departments.clients_ids do
--              departamento do time sem esse client_id). Os demais NÃO admin
--              precisam ter o cliente no escopo (ou ser is_admin).
-- O roteiro cria (só na transação) uma atividade e usa um material_id e um
-- activity_id que já existam no banco (copiados de linhas existentes, FK válida).
-- =============================================================================

BEGIN;

-- ── 0) Parâmetros ────────────────────────────────────────────────────────────
CREATE TEMP TABLE chk_param (k text PRIMARY KEY, v text NOT NULL) ON COMMIT DROP;
INSERT INTO chk_param (k, v) VALUES
    ('ova',      '<OVA_ID>'),
    ('admin',    '<UUID_ADMIN_SUPER>'),
    ('manager',  '<UUID_GESTOR>'),
    ('reviewer', '<UUID_REVISOR>'),
    ('plain',    '<UUID_COMUM>'),
    ('leader',   '<UUID_LIDER>'),
    ('outsider', '<UUID_FORA_DO_ESCOPO>');

-- ── Helpers ──────────────────────────────────────────────────────────────────
CREATE TEMP TABLE chk_last   (r jsonb) ON COMMIT DROP;
CREATE TEMP TABLE chk_result (n serial, cenario text, ok boolean, detalhe text) ON COMMIT DROP;
-- Ids guardados entre cenários (sessão, atividade de teste, material/alerta novos).
CREATE TEMP TABLE chk_ids    (k text PRIMARY KEY, v bigint) ON COMMIT DROP;

CREATE FUNCTION pg_temp.ova() RETURNS bigint LANGUAGE sql AS
$$ SELECT v::bigint FROM pg_temp.chk_param WHERE k = 'ova' $$;

CREATE FUNCTION pg_temp.ov() RETURNS bigint LANGUAGE sql AS
$$ SELECT ov_id FROM public.orders_visits_assets WHERE id = pg_temp.ova() $$;

CREATE FUNCTION pg_temp.asset_id() RETURNS bigint LANGUAGE sql AS
$$ SELECT asset_id FROM public.orders_visits_assets WHERE id = pg_temp.ova() $$;

CREATE FUNCTION pg_temp.uid(p_role text) RETURNS bigint LANGUAGE sql AS
$$ SELECT u.id FROM public.users u
    WHERE u.uuid = (SELECT v FROM pg_temp.chk_param WHERE k = p_role)::uuid $$;

CREATE FUNCTION pg_temp.contract_id() RETURNS bigint LANGUAGE sql AS
$$ SELECT o.contract_id FROM public.orders o
     JOIN public.orders_visits v ON v.o_id = o.id
    WHERE v.id = pg_temp.ov() $$;

CREATE FUNCTION pg_temp.id(p_k text) RETURNS bigint LANGUAGE sql AS
$$ SELECT v FROM pg_temp.chk_ids WHERE k = p_k $$;

CREATE FUNCTION pg_temp.keep(p_k text, p_v bigint) RETURNS void LANGUAGE sql AS
$$ INSERT INTO pg_temp.chk_ids (k, v) VALUES (p_k, p_v)
   ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v $$;

CREATE FUNCTION pg_temp.as_user(p_role text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_sub text;
BEGIN
    v_sub := CASE WHEN p_role IS NULL THEN ''
                  ELSE (SELECT v FROM pg_temp.chk_param WHERE k = p_role) END;
    PERFORM set_config('request.jwt.claim.sub', v_sub, true);
    PERFORM set_config('request.jwt.claims',
        CASE WHEN v_sub = '' THEN ''
             ELSE json_build_object('sub', v_sub, 'role', 'authenticated')::text END,
        true);
END $$;

-- O usuário p_role enxerga a OS da visita pelo escopo de clientes?
CREATE FUNCTION pg_temp.in_scope(p_role text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE v_ok boolean;
BEGIN
    PERFORM pg_temp.as_user(p_role);
    v_ok := public.fc_scope_is_unrestricted() OR EXISTS (
        SELECT 1 FROM public.orders o
         WHERE o.id = (SELECT v.o_id FROM public.orders_visits v WHERE v.id = pg_temp.ov())
           AND o.client_id = ANY (public.fc_scope_client_ids()));
    PERFORM pg_temp.as_user(NULL);
    RETURN v_ok;
END $$;

-- RPC de sessão como p_role (ova_id entra sozinho).
CREATE FUNCTION pg_temp.edit(p_role text, p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE r jsonb;
BEGIN
    PERFORM pg_temp.as_user(p_role);
    r := public.flow_order_visit_asset_edit_v1(jsonb_build_object('ova_id', pg_temp.ova()) || p_payload);
    PERFORM pg_temp.as_user(NULL);
    DELETE FROM pg_temp.chk_last;
    INSERT INTO pg_temp.chk_last VALUES (r);
    RETURN r;
END $$;

-- RPC de transição como p_role.
CREATE FUNCTION pg_temp.call(p_role text, p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE r jsonb;
BEGIN
    PERFORM pg_temp.as_user(p_role);
    r := public.flow_order_visit_asset_transition_v1(jsonb_build_object('ova_id', pg_temp.ova()) || p_payload);
    PERFORM pg_temp.as_user(NULL);
    DELETE FROM pg_temp.chk_last;
    INSERT INTO pg_temp.chk_last VALUES (r);
    RETURN r;
END $$;

CREATE FUNCTION pg_temp.last() RETURNS jsonb LANGUAGE sql AS
$$ SELECT r FROM pg_temp.chk_last LIMIT 1 $$;

CREATE FUNCTION pg_temp.ok() RETURNS boolean LANGUAGE sql AS
$$ SELECT COALESCE((pg_temp.last()->>'success')::boolean, false) $$;

CREATE FUNCTION pg_temp.refused(p_code text, p_message text DEFAULT NULL) RETURNS boolean LANGUAGE sql AS
$$ SELECT NOT pg_temp.ok()
      AND pg_temp.last()->>'code' = p_code
      AND (p_message IS NULL OR pg_temp.last()->>'message' = p_message) $$;

CREATE FUNCTION pg_temp.sid() RETURNS bigint LANGUAGE sql AS
$$ SELECT (pg_temp.last()->'session'->>'id')::bigint $$;

CREATE FUNCTION pg_temp.proc() RETURNS bigint LANGUAGE sql AS
$$ SELECT processing_id FROM public.orders_visits_assets WHERE id = pg_temp.ova() $$;

CREATE FUNCTION pg_temp.sstatus(p_id bigint) RETURNS text LANGUAGE sql AS
$$ SELECT status FROM public.orders_visits_assets_edit_sessions WHERE id = p_id $$;

CREATE FUNCTION pg_temp.before_comments() RETURNS text LANGUAGE sql AS
$$ SELECT before_comments FROM public.orders_visits_assets WHERE id = pg_temp.ova() $$;

CREATE FUNCTION pg_temp.chk(p_cenario text, p_ok boolean, p_detalhe text DEFAULT NULL) RETURNS void LANGUAGE sql AS
$$ INSERT INTO pg_temp.chk_result (cenario, ok, detalhe)
   VALUES (p_cenario, COALESCE(p_ok, false), COALESCE(p_detalhe, pg_temp.last()::text)) $$;

-- Estado de partida: visita sem aprovação/arquivamento, OVA na etapa p_processing,
-- reportado pelo líder; nenhuma sessão aberta para o OVA (descartadas na transação).
CREATE FUNCTION pg_temp.reset(p_processing int) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    UPDATE public.orders_visits_assets_edit_sessions
       SET status = 'discarded', closed_at = TIMEZONE('America/Sao_Paulo', CURRENT_TIMESTAMP)
     WHERE ova_id = pg_temp.ova() AND status = 'open';
    UPDATE public.orders_visits
       SET ov_is_filed = false, ov_approved_at = NULL, ov_approved_user_id = NULL
     WHERE id = pg_temp.ov();
    UPDATE public.orders_visits_assets
       SET processing_id = p_processing, is_filed = false, is_deleted = false, is_moved = false,
           reported_user_id = pg_temp.uid('leader'),
           reported_at = TIMEZONE('America/Sao_Paulo', CURRENT_TIMESTAMP) - interval '1 day',
           revised_user_id = NULL, revised_at = NULL,
           approved_user_id = NULL, approved_at = NULL,
           disapproved_user_id = NULL, disapproved_at = NULL,
           disapproved_notes = NULL, disapproved_reason_id = NULL,
           before_comments = 'CHK texto original'
     WHERE id = pg_temp.ova();
END $$;

-- Gestor do contrato (só nesta transação).
INSERT INTO public.contracts_managers (contract_id, manager_id, role, is_deleted, created_at)
SELECT pg_temp.contract_id(), pg_temp.uid('manager'), 'manager', false,
       TIMEZONE('America/Sao_Paulo', CURRENT_TIMESTAMP)
 WHERE pg_temp.contract_id() IS NOT NULL;

-- Atividade de teste do OVA (antes de qualquer sessão: entra no snapshot).
-- activity_id copiado de uma linha existente (FK válida).
WITH ins AS (
    INSERT INTO public.orders_visits_assets_activities (activity_id, ova_id, amount, is_deleted, created_at)
    SELECT (SELECT activity_id FROM public.orders_visits_assets_activities ORDER BY id DESC LIMIT 1),
           pg_temp.ova(), 1, false, TIMEZONE('America/Sao_Paulo', CURRENT_TIMESTAMP)
    RETURNING id
)
SELECT pg_temp.keep('act', id) FROM ins;

-- ── PRE) Premissas ───────────────────────────────────────────────────────────
SELECT pg_temp.chk('PRE ova existe, não excluído, com ativo', EXISTS (
    SELECT 1 FROM public.orders_visits_assets ova JOIN public.assets a ON a.id = ova.asset_id
     WHERE ova.id = pg_temp.ova() AND NOT COALESCE(ova.is_deleted, false)), NULL);
SELECT pg_temp.chk('PRE OS da visita tem contract_id', pg_temp.contract_id() IS NOT NULL, NULL);
SELECT pg_temp.chk('PRE todos os uuids existem em users',
    (SELECT bool_and(pg_temp.uid(k) IS NOT NULL) FROM pg_temp.chk_param WHERE k <> 'ova'), NULL);
SELECT pg_temp.chk('PRE admin é is_admin_super; demais não',
    (SELECT bool_and(COALESCE(u.is_admin_super, false) = (p.k = 'admin'))
       FROM pg_temp.chk_param p JOIN public.users u ON u.uuid = p.v::uuid WHERE p.k <> 'ova'), NULL);
SELECT pg_temp.as_user('reviewer');
SELECT pg_temp.chk('PRE reviewer tem review', public.fc_has_route_permission('orders_visits_processing_review', 'view'), NULL);
SELECT pg_temp.as_user('plain');
SELECT pg_temp.chk('PRE plain sem review', NOT public.fc_has_route_permission('orders_visits_processing_review', 'view'), NULL);
SELECT pg_temp.as_user(NULL);
SELECT pg_temp.chk('PRE outsider fora do escopo do cliente da OS', NOT pg_temp.in_scope('outsider')
    AND NOT COALESCE((SELECT u.is_admin FROM public.users u WHERE u.id = pg_temp.uid('outsider')), false), NULL);
SELECT pg_temp.chk('PRE manager/reviewer/plain/leader dentro do escopo',
    (SELECT bool_and(pg_temp.in_scope(k)) FROM pg_temp.chk_param
      WHERE k IN ('manager','reviewer','plain','leader')), NULL);
SELECT pg_temp.chk('PRE reviewer/plain não são gestores do contrato', NOT EXISTS (
    SELECT 1 FROM public.contracts_managers m
     WHERE m.contract_id = pg_temp.contract_id()
       AND m.manager_id IN (pg_temp.uid('plain'), pg_temp.uid('reviewer'))
       AND lower(m.role) = 'manager' AND NOT COALESCE(m.is_deleted, false)), NULL);
SELECT pg_temp.chk('PRE atividade de teste criada', pg_temp.id('act') IS NOT NULL, NULL);
SELECT pg_temp.chk('PRE existe material para copiar o material_id',
    EXISTS (SELECT 1 FROM public.orders_visits_assets_materials), NULL);

-- ── G) Permissões de execução ───────────────────────────────────────────────
SELECT pg_temp.chk('G1 authenticated executa a RPC de sessão',
    has_function_privilege('authenticated', 'public.flow_order_visit_asset_edit_v1(jsonb)', 'EXECUTE'), NULL);
SELECT pg_temp.chk('G2 anon NÃO executa a RPC de sessão',
    NOT has_function_privilege('anon', 'public.flow_order_visit_asset_edit_v1(jsonb)', 'EXECUTE'), NULL);
SELECT pg_temp.chk('G3 funções internas da sessão fora do alcance de authenticated/anon',
    NOT has_function_privilege('authenticated', 'public.fc_ova_edit_session_restore(bigint, bigint, character varying, text)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.fc_ova_edit_session_restore(bigint, bigint, character varying, text)', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'public.fc_ova_edit_session_changed_fields(jsonb, bigint)', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'public.fc_ova_edit_session_snapshot(bigint)', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'public.fc_ova_edit_session_skipped_column(text)', 'EXECUTE'), NULL);
SELECT pg_temp.chk('G4 authenticated só lê a tabela de sessões',
    has_table_privilege('authenticated', 'public.orders_visits_assets_edit_sessions', 'SELECT')
    AND NOT has_table_privilege('authenticated', 'public.orders_visits_assets_edit_sessions', 'INSERT')
    AND NOT has_table_privilege('authenticated', 'public.orders_visits_assets_edit_sessions', 'UPDATE')
    AND NOT has_table_privilege('authenticated', 'public.orders_visits_assets_edit_sessions', 'DELETE'), NULL);

-- ── B) begin ────────────────────────────────────────────────────────────────
-- B1 begin (revisor, review) em Reportado: cria sessão aberta com o snapshot
SELECT pg_temp.reset(2);
SELECT pg_temp.edit('reviewer', '{"op":"begin","mode":"review"}');
SELECT pg_temp.keep('s1', pg_temp.sid());
SELECT pg_temp.chk('B1 begin cria sessão', pg_temp.ok() AND pg_temp.last()->>'code' IS NULL
    AND (SELECT s.status = 'open' AND s.user_id = pg_temp.uid('reviewer') AND s.mode = 'review'
                AND s.snapshot->'ova'->>'processing_id' = '2'
                AND s.snapshot->'ova'->>'before_comments' = 'CHK texto original'
                AND jsonb_typeof(s.snapshot->'activities') = 'array'
                AND jsonb_typeof(s.snapshot->'materials') = 'array'
                AND jsonb_typeof(s.snapshot->'alerts') = 'array'
                AND EXISTS (SELECT 1 FROM jsonb_array_elements(s.snapshot->'activities') e
                             WHERE (e->>'id')::bigint = pg_temp.id('act'))
           FROM public.orders_visits_assets_edit_sessions s WHERE s.id = pg_temp.id('s1'))
    AND (pg_temp.last()->'session'->>'user_id')::bigint = pg_temp.uid('reviewer')
    AND pg_temp.last()->'session'->>'mode' = 'review'
    AND pg_temp.last()->'session'->>'started_at' IS NOT NULL);

-- B2 begin de novo pelo mesmo usuário -> resume, mesma sessão
SELECT pg_temp.edit('reviewer', '{"op":"begin","mode":"review"}');
SELECT pg_temp.chk('B2 begin do mesmo usuário -> resume', pg_temp.ok()
    AND pg_temp.last()->>'code' = 'resume' AND pg_temp.sid() = pg_temp.id('s1')
    AND (SELECT count(*) FROM public.orders_visits_assets_edit_sessions
          WHERE ova_id = pg_temp.ova() AND status = 'open') = 1);

-- B3 begin por outro usuário (gestor, approval) -> busy com os dados da sessão
SELECT pg_temp.edit('manager', '{"op":"begin","mode":"approval"}');
SELECT pg_temp.chk('B3 begin de outro usuário -> busy', pg_temp.refused('busy')
    AND pg_temp.sid() = pg_temp.id('s1')
    AND (pg_temp.last()->'session'->>'user_id')::bigint = pg_temp.uid('reviewer')
    AND pg_temp.last()->'session'->>'user_name' IS NOT NULL);

-- B4 begin sem permissão (comum, review) -> forbidden
SELECT pg_temp.edit('plain', '{"op":"begin","mode":"review"}');
SELECT pg_temp.chk('B4 begin sem permissão -> forbidden', pg_temp.refused('forbidden'));

-- B5 begin approval por quem não é gestor (revisor) -> forbidden
SELECT pg_temp.edit('reviewer', '{"op":"begin","mode":"approval"}');
SELECT pg_temp.chk('B5 begin approval (não gestor) -> forbidden', pg_temp.refused('forbidden'));

-- B6 modo inválido -> invalid
SELECT pg_temp.edit('reviewer', '{"op":"begin","mode":"voar"}');
SELECT pg_temp.chk('B6 modo inválido -> invalid', pg_temp.refused('invalid'));

-- ── C) cancel desfaz tudo ───────────────────────────────────────────────────
-- Alterações "do app" durante a sessão s1 (UPDATE/INSERT diretos, como o autosave):
--   texto, foto nova no antes, atividade desmarcada, material novo, alerta novo.
UPDATE public.orders_visits_assets
   SET before_comments = 'CHK alterado na revisão',
       before_img_file_path = COALESCE(before_img_file_path, 'companies/CHK/assets/' || asset_id),
       before_img_files_names = CASE WHEN jsonb_typeof(before_img_files_names) = 'array'
                                     THEN before_img_files_names ELSE '[]'::jsonb END || '["chk_foto_nova.jpg"]'::jsonb
 WHERE id = pg_temp.ova();
UPDATE public.orders_visits_assets_activities
   SET is_deleted = true, updated_at = TIMEZONE('America/Sao_Paulo', CURRENT_TIMESTAMP)
 WHERE id = pg_temp.id('act');
WITH ins AS (
    INSERT INTO public.orders_visits_assets_materials (ov_id, asset_id, material_id, amount, ova_id, created_at)
    SELECT pg_temp.ov(), pg_temp.asset_id(),
           (SELECT material_id FROM public.orders_visits_assets_materials ORDER BY id DESC LIMIT 1),
           3, pg_temp.ova(), TIMEZONE('America/Sao_Paulo', CURRENT_TIMESTAMP)
    RETURNING id
)
SELECT pg_temp.keep('mat_new', id) FROM ins;
WITH ins AS (
    INSERT INTO public.assets_alerts (asset_id, description, is_done, ova_id, created_at)
    VALUES (pg_temp.asset_id(), 'CHK alerta criado na revisão', false, pg_temp.ova(),
            TIMEZONE('America/Sao_Paulo', CURRENT_TIMESTAMP))
    RETURNING id
)
SELECT pg_temp.keep('alert_new', id) FROM ins;

-- C0 comum não cancela a sessão de outro -> forbidden, nada muda
SELECT pg_temp.edit('plain', jsonb_build_object('op', 'cancel', 'session_id', pg_temp.id('s1')));
SELECT pg_temp.chk('C0 comum cancela sessão de outro -> forbidden', pg_temp.refused('forbidden')
    AND pg_temp.sstatus(pg_temp.id('s1')) = 'open'
    AND pg_temp.before_comments() = 'CHK alterado na revisão');

-- C1 dono cancela: tudo volta ao snapshot
SELECT pg_temp.edit('reviewer', jsonb_build_object('op', 'cancel', 'session_id', pg_temp.id('s1')));
SELECT pg_temp.chk('C1 cancel ok e sessão cancelled', pg_temp.ok()
    AND pg_temp.sstatus(pg_temp.id('s1')) = 'cancelled'
    AND (SELECT closed_user_id = pg_temp.uid('reviewer') AND closed_at IS NOT NULL
           FROM public.orders_visits_assets_edit_sessions WHERE id = pg_temp.id('s1')));
SELECT pg_temp.chk('C2 texto e lista de fotos voltaram',
    (SELECT ova.before_comments = 'CHK texto original'
            AND (to_jsonb(ova)->'before_img_files_names') IS NOT DISTINCT FROM (s.snapshot->'ova'->'before_img_files_names')
       FROM public.orders_visits_assets ova, public.orders_visits_assets_edit_sessions s
      WHERE ova.id = pg_temp.ova() AND s.id = pg_temp.id('s1')), NULL);
SELECT pg_temp.chk('C3 atividade desmarcada voltou',
    (SELECT NOT is_deleted FROM public.orders_visits_assets_activities WHERE id = pg_temp.id('act')), NULL);
SELECT pg_temp.chk('C4 material novo sumiu',
    NOT EXISTS (SELECT 1 FROM public.orders_visits_assets_materials WHERE id = pg_temp.id('mat_new')), NULL);
SELECT pg_temp.chk('C5 alerta novo sumiu',
    NOT EXISTS (SELECT 1 FROM public.assets_alerts WHERE id = pg_temp.id('alert_new')), NULL);
SELECT pg_temp.chk('C6 orphan_photos traz a foto nova',
    EXISTS (SELECT 1 FROM jsonb_array_elements(pg_temp.last()->'orphan_photos') g,
                          jsonb_array_elements_text(g->'names') n
             WHERE n = 'chk_foto_nova.jpg' AND g->>'folder' IS NOT NULL));
SELECT pg_temp.chk('C7 etapa e autoria intactas',
    (SELECT processing_id = 2 AND reported_user_id = pg_temp.uid('leader') AND reported_at IS NOT NULL
            AND revised_user_id IS NULL AND approved_user_id IS NULL
       FROM public.orders_visits_assets WHERE id = pg_temp.ova()), NULL);
SELECT pg_temp.chk('C8 log review_cancelled com changed_fields',
    (SELECT l.user_id = pg_temp.uid('reviewer') AND l.from_processing_id = 2 AND l.to_processing_id = 2
            AND l.changed_fields ? 'before_comments' AND l.changed_fields ? 'before_img_files_names'
            AND l.changed_fields ? 'activities' AND l.changed_fields ? 'materials'
            AND l.changed_fields ? 'alerts'
            AND NOT (l.changed_fields ? 'updated_at')
       FROM public.orders_visits_assets_processing_logs l
      WHERE l.ova_id = pg_temp.ova() AND l.action = 'review_cancelled'
      ORDER BY l.id DESC LIMIT 1), NULL);

-- C9 cancelar de novo a mesma sessão (duplo toque) -> invalid, nada muda
SELECT pg_temp.edit('reviewer', jsonb_build_object('op', 'cancel', 'session_id', pg_temp.id('s1')));
SELECT pg_temp.chk('C9 cancel de sessão já encerrada -> invalid', pg_temp.refused('invalid')
    AND pg_temp.sstatus(pg_temp.id('s1')) = 'cancelled');

-- ── F) Confirmar (transition_v1 review/approve) ─────────────────────────────
-- F1 review sem session_id -> invalid 'Abra a revisão novamente.'
SELECT pg_temp.call('reviewer', '{"action":"review","expected_from":2}');
SELECT pg_temp.chk('F1 confirmar sem sessão -> invalid', pg_temp.refused('invalid', 'Abra a revisão novamente.')
    AND pg_temp.proc() = 2);

-- F2 review com sessão encerrada -> invalid
SELECT pg_temp.call('reviewer', jsonb_build_object('action', 'review', 'expected_from', 2, 'session_id', pg_temp.id('s1')));
SELECT pg_temp.chk('F2 confirmar com sessão encerrada -> invalid', pg_temp.refused('invalid', 'Abra a revisão novamente.')
    AND pg_temp.proc() = 2);

-- F3 begin + alterar só o texto do depois + confirmar: changed_fields = ["after_comments"]
SELECT pg_temp.edit('reviewer', '{"op":"begin","mode":"review"}');
SELECT pg_temp.keep('s2', pg_temp.sid());
UPDATE public.orders_visits_assets
   SET after_comments = COALESCE(after_comments, '') || ' CHK confirmado',
       updated_at = TIMEZONE('America/Sao_Paulo', CURRENT_TIMESTAMP)
 WHERE id = pg_temp.ova();

-- F3a sessão de outro usuário não serve -> invalid (gestor usando a sessão do revisor)
SELECT pg_temp.call('manager', jsonb_build_object('action', 'approve', 'expected_from', 2, 'session_id', pg_temp.id('s2')));
SELECT pg_temp.chk('F3a confirmar com sessão de outro usuário -> invalid',
    pg_temp.refused('invalid', 'Abra a revisão novamente.') AND pg_temp.proc() = 2
    AND pg_temp.sstatus(pg_temp.id('s2')) = 'open');

SELECT pg_temp.call('reviewer', jsonb_build_object('action', 'review', 'expected_from', 2, 'session_id', pg_temp.id('s2')));
SELECT pg_temp.chk('F3 confirmar com sessão: etapa 3, sessão confirmed', pg_temp.ok() AND pg_temp.proc() = 3
    AND pg_temp.sstatus(pg_temp.id('s2')) = 'confirmed'
    AND (SELECT closed_user_id = pg_temp.uid('reviewer')
           FROM public.orders_visits_assets_edit_sessions WHERE id = pg_temp.id('s2')));
SELECT pg_temp.chk('F4 log review com changed_fields = ["after_comments"]',
    (SELECT l.changed_fields = '["after_comments"]'::jsonb
       FROM public.orders_visits_assets_processing_logs l
      WHERE l.ova_id = pg_temp.ova() AND l.action = 'review'
      ORDER BY l.id DESC LIMIT 1), NULL);

-- ── D) Gestor descarta a sessão de outro ────────────────────────────────────
-- (OVA em Revisado = 3; revisor abre de novo e altera o texto)
SELECT pg_temp.edit('reviewer', '{"op":"begin","mode":"review"}');
SELECT pg_temp.keep('s3', pg_temp.sid());
UPDATE public.orders_visits_assets SET before_comments = 'CHK alterado (s3)' WHERE id = pg_temp.ova();
SELECT pg_temp.edit('manager', jsonb_build_object('op', 'cancel', 'session_id', pg_temp.id('s3')));
SELECT pg_temp.chk('D1 gestor descarta sessão de outro -> discarded e restaurado', pg_temp.ok()
    AND pg_temp.sstatus(pg_temp.id('s3')) = 'discarded'
    AND (SELECT closed_user_id = pg_temp.uid('manager')
           FROM public.orders_visits_assets_edit_sessions WHERE id = pg_temp.id('s3'))
    AND pg_temp.before_comments() = 'CHK texto original' AND pg_temp.proc() = 3);

-- ── R) Rejeitar com sessão aberta desfaz as alterações ──────────────────────
SELECT pg_temp.edit('admin', '{"op":"begin","mode":"review"}');
SELECT pg_temp.keep('s4', pg_temp.sid());
UPDATE public.orders_visits_assets SET before_comments = 'CHK alterado (s4)' WHERE id = pg_temp.ova();
SELECT pg_temp.call('admin', '{"action":"reject","expected_from":3,"reason_id":1,"notes":"CHK rejeitado"}');
SELECT pg_temp.chk('R1 rejeitar com sessão: status 4, alterações desfeitas, sessão cancelled', pg_temp.ok()
    AND pg_temp.proc() = 4 AND pg_temp.before_comments() = 'CHK texto original'
    AND pg_temp.sstatus(pg_temp.id('s4')) = 'cancelled'
    AND EXISTS (SELECT 1 FROM public.orders_visits_assets_processing_logs l
                 WHERE l.ova_id = pg_temp.ova() AND l.action = 'review_cancelled'
                   AND l.user_id = pg_temp.uid('admin') AND l.changed_fields ? 'before_comments'));

-- ── S) Etapa mudada pelo caminho antigo (APK atual) ─────────────────────────
-- S1 processing_id = 5 direto com sessão aberta -> cancel 'stale', nada restaurado
SELECT pg_temp.reset(2);
SELECT pg_temp.edit('reviewer', '{"op":"begin","mode":"review"}');
SELECT pg_temp.keep('s5', pg_temp.sid());
UPDATE public.orders_visits_assets SET before_comments = 'CHK alterado (s5)' WHERE id = pg_temp.ova();
UPDATE public.orders_visits_assets SET processing_id = 5 WHERE id = pg_temp.ova();
SELECT pg_temp.edit('reviewer', jsonb_build_object('op', 'cancel', 'session_id', pg_temp.id('s5')));
SELECT pg_temp.chk('S1 etapa 5 pelo caminho antigo -> stale, nada restaurado, discarded',
    pg_temp.refused('stale', 'O relatório mudou de etapa enquanto a revisão estava aberta; as alterações da revisão foram mantidas e a revisão foi encerrada.')
    AND pg_temp.before_comments() = 'CHK alterado (s5)' AND pg_temp.proc() = 5
    AND pg_temp.sstatus(pg_temp.id('s5')) = 'discarded');

-- S2 idem com processing_id = 1 (líder voltou para rascunho no APK)
SELECT pg_temp.reset(2);
SELECT pg_temp.edit('reviewer', '{"op":"begin","mode":"review"}');
SELECT pg_temp.keep('s6', pg_temp.sid());
UPDATE public.orders_visits_assets SET before_comments = 'CHK alterado (s6)' WHERE id = pg_temp.ova();
UPDATE public.orders_visits_assets SET processing_id = 1 WHERE id = pg_temp.ova();
SELECT pg_temp.edit('reviewer', jsonb_build_object('op', 'cancel', 'session_id', pg_temp.id('s6')));
SELECT pg_temp.chk('S2 etapa 1 pelo caminho antigo -> stale, nada restaurado, discarded',
    pg_temp.refused('stale') AND pg_temp.before_comments() = 'CHK alterado (s6)' AND pg_temp.proc() = 1
    AND pg_temp.sstatus(pg_temp.id('s6')) = 'discarded');

-- S3 begin depois disso cria sessão nova (volta para 2 direto, sem reset)
UPDATE public.orders_visits_assets SET processing_id = 2 WHERE id = pg_temp.ova();
SELECT pg_temp.edit('reviewer', '{"op":"begin","mode":"review"}');
SELECT pg_temp.keep('s7', pg_temp.sid());
SELECT pg_temp.chk('S3 begin depois do stale cria sessão nova', pg_temp.ok()
    AND pg_temp.last()->>'code' IS NULL AND pg_temp.id('s7') <> pg_temp.id('s6')
    AND pg_temp.sstatus(pg_temp.id('s7')) = 'open');

-- S4 begin fecha (discarded) sessão aberta de etapa velha antes de decidir busy:
--    s7 aberta em 2; APK revisa direto (3); gestor abre approval -> sessão nova dele
UPDATE public.orders_visits_assets SET processing_id = 3 WHERE id = pg_temp.ova();
SELECT pg_temp.edit('manager', '{"op":"begin","mode":"approval"}');
SELECT pg_temp.keep('s8', pg_temp.sid());
SELECT pg_temp.chk('S4 begin descarta sessão de etapa velha e cria a nova (sem busy)', pg_temp.ok()
    AND pg_temp.last()->>'code' IS NULL
    AND pg_temp.sstatus(pg_temp.id('s7')) = 'discarded'
    AND pg_temp.sstatus(pg_temp.id('s8')) = 'open'
    AND (pg_temp.last()->'session'->>'user_id')::bigint = pg_temp.uid('manager'));

-- S5 confirmar com sessão de etapa velha -> stale e sessão discarded, etapa intacta
UPDATE public.orders_visits_assets SET processing_id = 2 WHERE id = pg_temp.ova();
SELECT pg_temp.call('manager', jsonb_build_object('action', 'approve', 'expected_from', 2, 'session_id', pg_temp.id('s8')));
SELECT pg_temp.chk('S5 confirmar com etapa mudada pelo caminho antigo -> stale', pg_temp.refused('stale')
    AND pg_temp.proc() = 2 AND pg_temp.sstatus(pg_temp.id('s8')) = 'discarded');

-- ── P) Listas de fotos x triggers do nome único (*_img_file_name) ───────────
-- P1 cópia com lista VAZIA + foto adicionada na sessão -> volta vazia e o nome
--    único fica coerente (NULL). (Se a restauração gravasse after_img_file_name,
--    o trigger reescreveria a lista como [null].)
SELECT pg_temp.reset(2);
UPDATE public.orders_visits_assets
   SET after_img_files_names = '[]'::jsonb,
       after_img_file_path = COALESCE(after_img_file_path, 'companies/CHK/assets/' || asset_id)
 WHERE id = pg_temp.ova();
SELECT pg_temp.edit('reviewer', '{"op":"begin","mode":"review"}');
SELECT pg_temp.keep('sp1', pg_temp.sid());
UPDATE public.orders_visits_assets SET after_img_files_names = '["chk_p1.jpg"]'::jsonb WHERE id = pg_temp.ova();
SELECT pg_temp.edit('reviewer', jsonb_build_object('op', 'cancel', 'session_id', pg_temp.id('sp1')));
SELECT pg_temp.chk('P1 lista vazia + foto nova -> volta vazia, nome único coerente', pg_temp.ok()
    AND (SELECT COALESCE(to_jsonb(ova)->'after_img_files_names', 'null'::jsonb) IN ('[]'::jsonb, 'null'::jsonb)
                AND ova.after_img_file_name IS NULL
           FROM public.orders_visits_assets ova WHERE ova.id = pg_temp.ova()));

-- P2 lista com 2 fotos, a PRIMEIRA removida na sessão -> as duas voltam, na ordem
UPDATE public.orders_visits_assets SET after_img_files_names = '["chk_a.jpg","chk_b.jpg"]'::jsonb WHERE id = pg_temp.ova();
SELECT pg_temp.edit('reviewer', '{"op":"begin","mode":"review"}');
SELECT pg_temp.keep('sp2', pg_temp.sid());
UPDATE public.orders_visits_assets SET after_img_files_names = '["chk_b.jpg"]'::jsonb WHERE id = pg_temp.ova();
SELECT pg_temp.edit('reviewer', jsonb_build_object('op', 'cancel', 'session_id', pg_temp.id('sp2')));
SELECT pg_temp.chk('P2 primeira foto removida -> as duas voltam na ordem, nome único = a primeira', pg_temp.ok()
    AND (SELECT ova.after_img_files_names = '["chk_a.jpg","chk_b.jpg"]'::jsonb
                AND ova.after_img_file_name = 'chk_a.jpg'
           FROM public.orders_visits_assets ova WHERE ova.id = pg_temp.ova()));

-- ── A) Alertas: escopo do OVA ───────────────────────────────────────────────
-- Alerta X do mesmo ativo SEM ser deste OVA (outra visita) e alerta Y deste OVA.
-- Na sessão: outro usuário conclui X; Y tem a descrição alterada e é ligado à OS
-- (o_id, como linkAlertsToOrder). Cancelar: X NÃO volta; Y volta a descrição e
-- mantém o o_id.
WITH ins AS (
    INSERT INTO public.assets_alerts (asset_id, description, is_done, ova_id, created_at)
    VALUES (pg_temp.asset_id(), 'CHK alerta de outra visita', false, NULL,
            TIMEZONE('America/Sao_Paulo', CURRENT_TIMESTAMP))
    RETURNING id
)
SELECT pg_temp.keep('alert_x', id) FROM ins;
WITH ins AS (
    INSERT INTO public.assets_alerts (asset_id, description, is_done, ova_id, o_id, created_at)
    VALUES (pg_temp.asset_id(), 'CHK alerta deste OVA', false, pg_temp.ova(), NULL,
            TIMEZONE('America/Sao_Paulo', CURRENT_TIMESTAMP))
    RETURNING id
)
SELECT pg_temp.keep('alert_y', id) FROM ins;
SELECT pg_temp.edit('reviewer', '{"op":"begin","mode":"review"}');
SELECT pg_temp.keep('sa1', pg_temp.sid());
UPDATE public.assets_alerts SET is_done = true WHERE id = pg_temp.id('alert_x');
UPDATE public.assets_alerts
   SET description = 'CHK alerta deste OVA (alterado)',
       o_id = (SELECT o_id FROM public.orders_visits WHERE id = pg_temp.ov())
 WHERE id = pg_temp.id('alert_y');
SELECT pg_temp.edit('reviewer', jsonb_build_object('op', 'cancel', 'session_id', pg_temp.id('sa1')));
SELECT pg_temp.chk('A1 alerta de outra visita do mesmo ativo NÃO é revertido', pg_temp.ok()
    AND (SELECT is_done FROM public.assets_alerts WHERE id = pg_temp.id('alert_x')));
SELECT pg_temp.chk('A2 alerta deste OVA volta a descrição e mantém o o_id da sessão',
    (SELECT description = 'CHK alerta deste OVA' AND o_id IS NOT DISTINCT FROM
                (SELECT o_id FROM public.orders_visits WHERE id = pg_temp.ov())
       FROM public.assets_alerts WHERE id = pg_temp.id('alert_y')), NULL);
SELECT pg_temp.chk('A3 changed_fields do cancel tem alerts (só pelo alerta deste OVA)',
    (SELECT l.changed_fields ? 'alerts'
       FROM public.orders_visits_assets_processing_logs l
      WHERE l.ova_id = pg_temp.ova() AND l.action = 'review_cancelled'
      ORDER BY l.id DESC LIMIT 1), NULL);

-- ── E) Escopo de clientes: usuário restrito fora do escopo -> forbidden ──────
-- As duas RPCs são SECURITY DEFINER (ignoram client_scope_all) e repetem a regra.
SELECT pg_temp.reset(2);
SELECT pg_temp.edit('outsider', '{"op":"begin","mode":"review"}');
SELECT pg_temp.chk('E1 begin fora do escopo -> forbidden',
    pg_temp.refused('forbidden', 'Relatório fora do seu escopo de clientes.')
    AND NOT EXISTS (SELECT 1 FROM public.orders_visits_assets_edit_sessions
                     WHERE ova_id = pg_temp.ova() AND status = 'open'));
SELECT pg_temp.edit('admin', '{"op":"begin","mode":"review"}');
SELECT pg_temp.keep('s9', pg_temp.sid());
SELECT pg_temp.edit('outsider', jsonb_build_object('op', 'cancel', 'session_id', pg_temp.id('s9')));
SELECT pg_temp.chk('E2 cancel fora do escopo -> forbidden, sessão segue aberta',
    pg_temp.refused('forbidden', 'Relatório fora do seu escopo de clientes.')
    AND pg_temp.sstatus(pg_temp.id('s9')) = 'open');
SELECT pg_temp.call('outsider', '{"action":"reject","expected_from":2,"reason_id":1}');
SELECT pg_temp.chk('E3 reject fora do escopo -> forbidden, sessão segue aberta',
    pg_temp.refused('forbidden', 'Relatório fora do seu escopo de clientes.')
    AND pg_temp.proc() = 2 AND pg_temp.sstatus(pg_temp.id('s9')) = 'open');
-- E4 reject com motivo 99 ("Outro") sem notes -> invalid; a sessão não é desfeita
SELECT pg_temp.call('admin', '{"action":"reject","expected_from":2,"reason_id":99,"notes":"  "}');
SELECT pg_temp.chk('E4 reject 99 sem notes -> invalid',
    pg_temp.refused('invalid', 'Descreva o motivo da rejeição.')
    AND pg_temp.proc() = 2 AND pg_temp.sstatus(pg_temp.id('s9')) = 'open');

-- ── V) Validações do begin ──────────────────────────────────────────────────
-- V1 begin em Rascunho -> invalid
SELECT pg_temp.reset(1);
SELECT pg_temp.edit('admin', '{"op":"begin","mode":"review"}');
SELECT pg_temp.chk('V1 begin em rascunho -> invalid', pg_temp.refused('invalid'));
-- V2 sem usuário -> forbidden
SELECT pg_temp.edit(NULL, '{"op":"begin","mode":"review"}');
SELECT pg_temp.chk('V2 sem usuário -> forbidden', pg_temp.refused('forbidden', 'Usuário não autenticado.'));
-- V3 op desconhecida -> invalid
SELECT pg_temp.edit('admin', '{"op":"voar"}');
SELECT pg_temp.chk('V3 op inválida -> invalid', pg_temp.refused('invalid'));

-- ── Resultado ────────────────────────────────────────────────────────────────
SELECT n, cenario, ok, CASE WHEN ok THEN NULL ELSE detalhe END AS detalhe
  FROM chk_result ORDER BY n;

-- SQL Editor do Studio (mostra só o último resultado): este bloco TERMINA
-- SEMPRE COM ERRO DE PROPÓSITO, com o resumo "CHECKS: X de Y ok" e as falhas.
DO $chk$
DECLARE v_total int; v_ok int; v_fail text;
BEGIN
    SELECT count(*), count(*) FILTER (WHERE ok) INTO v_total, v_ok FROM chk_result;
    SELECT string_agg(cenario || ' => ' || COALESCE(detalhe, '-'), E'\n' ORDER BY n)
      INTO v_fail FROM chk_result WHERE NOT ok;
    RAISE EXCEPTION 'CHECKS: % de % ok (erro esperado: a transação é descartada)%',
        v_ok, v_total, COALESCE(E'\nFALHAS:\n' || v_fail, '');
END
$chk$;

ROLLBACK;
