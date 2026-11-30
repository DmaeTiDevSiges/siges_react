-- =============================================================================
-- ROTEIRO DE VERIFICAÇÃO MANUAL — flow_order_visit_asset_transition_v1
--   + fc_ova_sync_visit_counters + tgr_orders_visits_file_assets
-- Migration: 20261120_create_flow_order_visit_asset_transition_v1.sql
--
-- COMO RODAR (SQL Editor do Supabase, como postgres):
--   1. Aplicar antes 20261120_create_ova_processing_logs_and_rejection_reasons.sql
--      e 20261120_create_flow_order_visit_asset_transition_v1.sql.
--   2. Preencher os <PLACEHOLDERS> do bloco 0 (ids e uuids reais).
--   3. Rodar o arquivo INTEIRO de uma vez. Ele abre BEGIN e termina em ROLLBACK:
--      nada fica gravado (nem logs, nem notificações, nem o arquivamento). O
--      webhook do n8n (INSERT em users_notifications) usa a fila do pg_net, que
--      também é desfeita no ROLLBACK — nenhum WhatsApp sai.
--   4. O último SELECT mostra uma linha por cenário: ok = true em TODAS.
--      Se alguma vier false, a coluna "detalhe" traz o retorno da RPC.
--   5. Se o SQL Editor responder 'current transaction is aborted' depois de
--      rodar o roteiro, execute `ROLLBACK;` sozinho.
--
-- Como o usuário é simulado: a RPC lê auth.uid(), que vem do JWT da requisição.
-- No SQL Editor o helper pg_temp.as_user() faz o equivalente a
--     SELECT set_config('request.jwt.claim.sub', '<uuid>', true);
--     SELECT set_config('request.jwt.claims',
--            '{"sub":"<uuid>","role":"authenticated"}', true);
-- e o cenário do APK também troca o papel com SET LOCAL ROLE authenticated
-- (o UPDATE direto do app roda como authenticated, sujeito à RLS).
--
-- ESCOLHA DOS DADOS (bloco 0):
--   ova      : um relatório de ativo (orders_visits_assets.id) NÃO excluído,
--              de uma visita com OS que tenha contract_id preenchido.
--              De preferência numa visita com 6 ou mais ativos (cenários de
--              arquivamento distribuem as 5 etapas entre os ativos da visita).
--   admin    : usuário is_admin_super = true.
--   leader   : NÃO admin. O roteiro o torna líder da visita (só na transação).
--   manager  : NÃO admin. O roteiro o torna gestor ('manager') do contrato.
--   reviewer : NÃO admin, COM orders_visits_processing_review (view), não gestor.
--   rejecter : NÃO admin, COM orders_visits_processing_disapprove (view), não gestor.
--              (pode ser o mesmo uuid do reviewer)
--   plain    : NÃO admin, SEM as duas permissões, não líder e não gestor.
--   outsider : NÃO is_admin e NÃO is_admin_super, com escopo de clientes que NÃO
--              inclui o cliente da OS da visita (departamento do time sem esse
--              client_id em cfg_departments.clients_ids). Os demais NÃO admin
--              precisam ter o cliente no escopo (ou ser is_admin).
-- Os cenários "PRE" no resultado conferem essas premissas antes de tudo.
-- =============================================================================

BEGIN;

-- ── 0) Parâmetros ────────────────────────────────────────────────────────────
CREATE TEMP TABLE chk_param (k text PRIMARY KEY, v text NOT NULL) ON COMMIT DROP;
INSERT INTO chk_param (k, v) VALUES
    ('ova',      '<OVA_ID>'),
    ('admin',    '<UUID_ADMIN_SUPER>'),
    ('leader',   '<UUID_LIDER>'),
    ('manager',  '<UUID_GESTOR>'),
    ('reviewer', '<UUID_REVISOR>'),
    ('rejecter', '<UUID_REJEITADOR>'),
    ('plain',    '<UUID_COMUM>'),
    ('outsider', '<UUID_FORA_DO_ESCOPO>');

-- ── Helpers (pg_temp: somem no fim da sessão/transação) ─────────────────────
CREATE TEMP TABLE chk_last   (r jsonb) ON COMMIT DROP;
CREATE TEMP TABLE chk_result (n serial, cenario text, ok boolean, detalhe text) ON COMMIT DROP;
CREATE TEMP TABLE chk_asset0 ON COMMIT DROP AS
    SELECT a.* FROM public.assets a
     WHERE a.id = (SELECT ova.asset_id FROM public.orders_visits_assets ova
                    WHERE ova.id = (SELECT v FROM chk_param WHERE k = 'ova')::bigint);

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

-- Simula o JWT do usuário (NULL = sem usuário).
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

-- Chama a RPC como p_role; ova_id entra sozinho (o payload pode sobrescrever).
CREATE FUNCTION pg_temp.call(p_role text, p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE r jsonb;
BEGIN
    PERFORM pg_temp.as_user(p_role);
    r := public.flow_order_visit_asset_transition_v1(
             jsonb_build_object('ova_id', pg_temp.ova()) || p_payload);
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

CREATE FUNCTION pg_temp.proc() RETURNS bigint LANGUAGE sql AS
$$ SELECT processing_id FROM public.orders_visits_assets WHERE id = pg_temp.ova() $$;

CREATE FUNCTION pg_temp.chk(p_cenario text, p_ok boolean, p_detalhe text DEFAULT NULL) RETURNS void LANGUAGE sql AS
$$ INSERT INTO pg_temp.chk_result (cenario, ok, detalhe)
   VALUES (p_cenario, COALESCE(p_ok, false), COALESCE(p_detalhe, pg_temp.last()::text)) $$;

-- Quantos logs o OVA tem (para conferir "nada gravou").
CREATE FUNCTION pg_temp.nlogs() RETURNS bigint LANGUAGE sql AS
$$ SELECT count(*) FROM public.orders_visits_assets_processing_logs WHERE ova_id = pg_temp.ova() $$;

-- Contadores da visita = fórmula de syncOrderVisitAssetsProcessing
-- (visitsService.ts): todas as linhas do ov_id, sem filtro de is_deleted;
-- "não arquivado" = !is_filed (NULL conta como não arquivado).
CREATE FUNCTION pg_temp.counters_ok() RETURNS boolean LANGUAGE sql AS $$
    SELECT (v.ov_assets_amount, v.ov_assets_draft_amount, v.ov_assets_reported_amount,
            v.ov_assets_revised_amount, v.ov_assets_disapproved_amount,
            v.ov_assets_approved_no_filed_amount, v.ov_assets_approved_filed_amount)
           IS NOT DISTINCT FROM
           (c.total, c.d1, c.d2, c.d3, c.d4, c.d5n, c.d5f)
      FROM public.orders_visits v,
           (SELECT count(*)::int AS total,
                   count(*) FILTER (WHERE processing_id = 1)::int AS d1,
                   count(*) FILTER (WHERE processing_id = 2)::int AS d2,
                   count(*) FILTER (WHERE processing_id = 3)::int AS d3,
                   count(*) FILTER (WHERE processing_id = 4)::int AS d4,
                   count(*) FILTER (WHERE processing_id = 5 AND NOT COALESCE(is_filed, false))::int AS d5n,
                   count(*) FILTER (WHERE processing_id = 5 AND COALESCE(is_filed, false))::int AS d5f
              FROM public.orders_visits_assets WHERE ov_id = pg_temp.ov()) c
     WHERE v.id = pg_temp.ov()
$$;

-- Estado inicial controlado: visita em rascunho, não aprovada/arquivada; OVA na
-- etapa p_processing, sem movimentação, reportado pelo líder; ativo como no início.
CREATE FUNCTION pg_temp.reset(p_processing int, p_visit_processing int DEFAULT 1) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    UPDATE public.orders_visits
       SET ov_is_filed = false, ov_approved_at = NULL, ov_approved_user_id = NULL,
           ov_approved_filed_user_id = NULL, ov_approved_filed_at = NULL,
           ov_processing_id = p_visit_processing
     WHERE id = pg_temp.ov();
    UPDATE public.orders_visits_assets
       SET processing_id = p_processing, is_filed = false, filed_user_id = NULL, filed_at = NULL,
           is_deleted = false, is_moved = false,
           reported_user_id = pg_temp.uid('leader'), reported_at = NULL,
           revised_user_id = NULL, revised_at = NULL,
           approved_user_id = NULL, approved_at = NULL,
           disapproved_user_id = NULL, disapproved_at = NULL,
           disapproved_notes = NULL, disapproved_reason_id = NULL
     WHERE id = pg_temp.ova();
    UPDATE public.assets a
       SET status_id = a0.status_id, status_at = a0.status_at, unit_id = a0.unit_id,
           tag_id = a0.tag_id, tag_sub_id = a0.tag_sub_id,
           unit_asset_tag_id = a0.unit_asset_tag_id, priority_id = a0.priority_id,
           comments = a0.comments
      FROM pg_temp.chk_asset0 a0
     WHERE a.id = a0.id;
END $$;

-- Movimentação de teste: muda prioridade e comentário (status_at sempre muda).
-- Demais after_* NULL = "não mexer".
CREATE FUNCTION pg_temp.set_moved() RETURNS void LANGUAGE sql AS $$
    UPDATE public.orders_visits_assets ova
       SET is_moved = true,
           after_status_id = NULL, after_unit_id = NULL, after_tag_id = NULL,
           after_tag_sub_id = NULL, after_unit_asset_tag_id = NULL,
           after_priority_id = CASE WHEN a0.priority_id = 1 THEN 2 ELSE 1 END,
           moved_comments = 'CHK comentário da movimentação',
           before_priority_id = a0.priority_id,
           before_comments = 'CHK before_comments (não deve voltar no estorno)'
      FROM pg_temp.chk_asset0 a0
     WHERE ova.id = pg_temp.ova()
$$;

-- Prepara a visita: líder e gestor do contrato (só nesta transação).
UPDATE public.orders_visits SET ov_team_leader_id = pg_temp.uid('leader') WHERE id = pg_temp.ov();
INSERT INTO public.contracts_managers (contract_id, manager_id, role, is_deleted, created_at)
SELECT pg_temp.contract_id(), pg_temp.uid('manager'), 'manager', false,
       TIMEZONE('America/Sao_Paulo', CURRENT_TIMESTAMP)
 WHERE pg_temp.contract_id() IS NOT NULL;

-- ── PRE) Premissas dos dados ────────────────────────────────────────────────
SELECT pg_temp.chk('PRE ova existe, não excluído, com ativo', EXISTS (
    SELECT 1 FROM public.orders_visits_assets
     WHERE id = pg_temp.ova() AND NOT COALESCE(is_deleted, false)) AND EXISTS (SELECT 1 FROM pg_temp.chk_asset0), NULL);
SELECT pg_temp.chk('PRE OS da visita tem contract_id', pg_temp.contract_id() IS NOT NULL, NULL);
SELECT pg_temp.chk('PRE todos os uuids existem em users',
    (SELECT bool_and(pg_temp.uid(k) IS NOT NULL) FROM pg_temp.chk_param WHERE k <> 'ova'), NULL);
SELECT pg_temp.chk('PRE admin é is_admin_super; demais não',
    (SELECT bool_and(COALESCE(u.is_admin_super, false) = (p.k = 'admin'))
       FROM pg_temp.chk_param p JOIN public.users u ON u.uuid = p.v::uuid WHERE p.k <> 'ova'), NULL);
SELECT pg_temp.as_user('reviewer');
SELECT pg_temp.chk('PRE reviewer tem review', public.fc_has_route_permission('orders_visits_processing_review', 'view'), NULL);
SELECT pg_temp.as_user('rejecter');
SELECT pg_temp.chk('PRE rejecter tem disapprove', public.fc_has_route_permission('orders_visits_processing_disapprove', 'view'), NULL);
SELECT pg_temp.as_user('plain');
SELECT pg_temp.chk('PRE plain sem review/disapprove',
    NOT public.fc_has_route_permission('orders_visits_processing_review', 'view')
    AND NOT public.fc_has_route_permission('orders_visits_processing_disapprove', 'view'), NULL);
SELECT pg_temp.as_user('admin');
SELECT pg_temp.chk('PRE fc_has_route_permission = true para is_admin_super',
    public.fc_has_route_permission('orders_visits_processing_review', 'view')
    AND public.fc_has_route_permission('orders_visits_processing_disapprove', 'view'), NULL);
SELECT pg_temp.as_user('outsider');
SELECT pg_temp.chk('PRE outsider fora do escopo do cliente da OS',
    NOT public.fc_scope_is_unrestricted()
    AND NOT EXISTS (SELECT 1 FROM public.orders o
                     WHERE o.id = (SELECT v.o_id FROM public.orders_visits v WHERE v.id = pg_temp.ov())
                       AND o.client_id = ANY (public.fc_scope_client_ids())), NULL);
SELECT pg_temp.as_user(NULL);
SELECT pg_temp.chk('PRE leader/manager/reviewer/rejecter/plain dentro do escopo',
    (SELECT bool_and(pg_temp.in_scope(k)) FROM pg_temp.chk_param
      WHERE k IN ('leader','manager','reviewer','rejecter','plain')), NULL);
SELECT pg_temp.chk('PRE plain/reviewer/rejecter não são gestores do contrato', NOT EXISTS (
    SELECT 1 FROM public.contracts_managers m
     WHERE m.contract_id = pg_temp.contract_id()
       AND m.manager_id IN (pg_temp.uid('plain'), pg_temp.uid('reviewer'), pg_temp.uid('rejecter'), pg_temp.uid('leader'))
       AND lower(m.role) = 'manager' AND NOT COALESCE(m.is_deleted, false)), NULL);

-- ── G) Permissões de execução ───────────────────────────────────────────────
-- Esperado: authenticated executa a RPC; anon não; fc_ova_sync_visit_counters
-- não é executável por authenticated nem anon.
SELECT pg_temp.chk('G1 authenticated executa a RPC',
    has_function_privilege('authenticated', 'public.flow_order_visit_asset_transition_v1(jsonb)', 'EXECUTE'), NULL);
SELECT pg_temp.chk('G2 anon NÃO executa a RPC',
    NOT has_function_privilege('anon', 'public.flow_order_visit_asset_transition_v1(jsonb)', 'EXECUTE'), NULL);
SELECT pg_temp.chk('G3 authenticated NÃO executa fc_ova_sync_visit_counters',
    NOT has_function_privilege('authenticated', 'public.fc_ova_sync_visit_counters(bigint)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.fc_ova_sync_visit_counters(bigint)', 'EXECUTE'), NULL);

-- ── P) Payload / autenticação ───────────────────────────────────────────────
-- P1: sem usuário -> forbidden 'Usuário não autenticado.'
SELECT pg_temp.call(NULL, '{"action":"report","expected_from":1}');
SELECT pg_temp.chk('P1 sem usuário -> forbidden', pg_temp.refused('forbidden', 'Usuário não autenticado.'));
-- P2: ação desconhecida -> invalid
SELECT pg_temp.call('admin', '{"action":"voar","expected_from":1}');
SELECT pg_temp.chk('P2 ação inválida -> invalid', pg_temp.refused('invalid'));
-- P3: sem expected_from -> invalid
SELECT pg_temp.call('admin', '{"action":"report"}');
SELECT pg_temp.chk('P3 sem expected_from -> invalid', pg_temp.refused('invalid'));
-- P4: client_uuid malformado -> invalid
SELECT pg_temp.call('admin', '{"action":"report","expected_from":1,"client_uuid":"xyz"}');
SELECT pg_temp.chk('P4 client_uuid inválido -> invalid', pg_temp.refused('invalid'));

-- ── T) Tabela de transições ─────────────────────────────────────────────────
-- T01 report 1->2 por qualquer usuário: ok, reported_user_id = plain
SELECT pg_temp.reset(1);
SELECT pg_temp.call('plain', '{"action":"report","expected_from":1}');
SELECT pg_temp.chk('T01 report 1->2 (plain) ok', pg_temp.ok() AND pg_temp.proc() = 2
    AND (pg_temp.last()->>'processing_id')::int = 2
    AND (SELECT reported_user_id = pg_temp.uid('plain') AND reported_at IS NOT NULL
           FROM public.orders_visits_assets WHERE id = pg_temp.ova())
    AND pg_temp.counters_ok());

-- T02 report 4->2: limpa disapproved_* e disapproved_reason_id
SELECT pg_temp.reset(4);
UPDATE public.orders_visits_assets SET disapproved_user_id = pg_temp.uid('rejecter'),
       disapproved_at = TIMEZONE('America/Sao_Paulo', CURRENT_TIMESTAMP),
       disapproved_notes = 'CHK', disapproved_reason_id = 1 WHERE id = pg_temp.ova();
SELECT pg_temp.call('leader', '{"action":"report","expected_from":4}');
SELECT pg_temp.chk('T02 report 4->2 limpa rejeição', pg_temp.ok() AND pg_temp.proc() = 2
    AND (SELECT disapproved_user_id IS NULL AND disapproved_at IS NULL AND disapproved_notes IS NULL
                AND disapproved_reason_id IS NULL
           FROM public.orders_visits_assets WHERE id = pg_temp.ova()));

-- T03 report a partir de 2 -> invalid (etapa não permite)
SELECT pg_temp.reset(2);
SELECT pg_temp.call('admin', '{"action":"report","expected_from":2}');
SELECT pg_temp.chk('T03 report de 2 -> invalid', pg_temp.refused('invalid') AND pg_temp.proc() = 2);

-- T04 revert_draft 2->1 pelo líder, visita em rascunho: ok, só processing_id
SELECT pg_temp.reset(2, 1);
SELECT pg_temp.call('leader', '{"action":"revert_draft","expected_from":2}');
SELECT pg_temp.chk('T04 revert_draft (líder, visita rascunho) ok', pg_temp.ok() AND pg_temp.proc() = 1
    AND (SELECT reported_user_id = pg_temp.uid('leader') FROM public.orders_visits_assets WHERE id = pg_temp.ova()));

-- T05 revert_draft por usuário comum -> forbidden
SELECT pg_temp.reset(2, 1);
SELECT pg_temp.call('plain', '{"action":"revert_draft","expected_from":2}');
SELECT pg_temp.chk('T05 revert_draft (plain) -> forbidden', pg_temp.refused('forbidden') AND pg_temp.proc() = 2);

-- T06 revert_draft pelo admin com visita fora de rascunho -> invalid (admin não pula a condição extra)
SELECT pg_temp.reset(2, 2);
SELECT pg_temp.call('admin', '{"action":"revert_draft","expected_from":2}');
SELECT pg_temp.chk('T06 revert_draft (admin, visita ov_processing_id=2) -> invalid', pg_temp.refused('invalid') AND pg_temp.proc() = 2);

-- T07 revert_draft pelo admin, visita em rascunho: ok
SELECT pg_temp.reset(2, 1);
SELECT pg_temp.call('admin', '{"action":"revert_draft","expected_from":2}');
SELECT pg_temp.chk('T07 revert_draft (admin) ok', pg_temp.ok() AND pg_temp.proc() = 1);

-- T08 review 2->3 pelo revisor: ok, revised_user_id/at
SELECT pg_temp.reset(2);
SELECT pg_temp.call('reviewer', '{"action":"review","expected_from":2}');
SELECT pg_temp.chk('T08 review 2->3 (reviewer) ok', pg_temp.ok() AND pg_temp.proc() = 3
    AND (SELECT revised_user_id = pg_temp.uid('reviewer') AND revised_at IS NOT NULL
           FROM public.orders_visits_assets WHERE id = pg_temp.ova()));

-- T09 review 3->3 (revisar de novo): ok
SELECT pg_temp.call('reviewer', '{"action":"review","expected_from":3}');
SELECT pg_temp.chk('T09 review 3->3 ok', pg_temp.ok() AND pg_temp.proc() = 3);

-- T10 review por usuário comum -> forbidden
SELECT pg_temp.reset(2);
SELECT pg_temp.call('plain', '{"action":"review","expected_from":2}');
SELECT pg_temp.chk('T10 review (plain) -> forbidden', pg_temp.refused('forbidden') AND pg_temp.proc() = 2);

-- T11 review a partir de 1 -> invalid
SELECT pg_temp.reset(1);
SELECT pg_temp.call('admin', '{"action":"review","expected_from":1}');
SELECT pg_temp.chk('T11 review de 1 -> invalid', pg_temp.refused('invalid') AND pg_temp.proc() = 1);

-- T12 reject 3->4 com motivo: ok + 1 notificação ao reported_user_id (líder)
SELECT pg_temp.reset(3);
SELECT pg_temp.call('rejecter', '{"action":"reject","expected_from":3,"reason_id":1,"notes":"CHK foto escura"}');
SELECT pg_temp.chk('T12 reject 3->4 (rejecter) ok', pg_temp.ok() AND pg_temp.proc() = 4
    AND (SELECT disapproved_user_id = pg_temp.uid('rejecter') AND disapproved_at IS NOT NULL
                AND disapproved_notes = 'CHK foto escura' AND disapproved_reason_id = 1
           FROM public.orders_visits_assets WHERE id = pg_temp.ova()));
-- page_target 'visit' = o mesmo das notificações de visita existentes (chat da visita)
SELECT pg_temp.chk('T12b notificação ova_rejected para o líder', EXISTS (
    SELECT 1 FROM public.users_notifications n
     WHERE n.user_id_to = pg_temp.uid('leader') AND n.user_id_from = pg_temp.uid('rejecter')
       AND n.type = 'ova_rejected' AND n.title = 'Relatório do ativo rejeitado'
       AND n.body = (SELECT description FROM public.cfg_orders_visits_assets_rejection_reasons WHERE id = 1)
       AND n.ov_id = pg_temp.ov() AND n.page_target = 'visit'
       AND n.o_id = (SELECT o_id FROM public.orders_visits WHERE id = pg_temp.ov())), NULL);
SELECT pg_temp.chk('T12c log reject com reason_id e notes', EXISTS (
    SELECT 1 FROM public.orders_visits_assets_processing_logs l
     WHERE l.ova_id = pg_temp.ova() AND l.action = 'reject' AND l.from_processing_id = 3
       AND l.to_processing_id = 4 AND l.reason_id = 1 AND l.notes = 'CHK foto escura'
       AND l.user_id = pg_temp.uid('rejecter') AND l.changed_fields IS NULL), NULL);

-- T13 reject sem motivo -> invalid
SELECT pg_temp.reset(2);
SELECT pg_temp.call('rejecter', '{"action":"reject","expected_from":2}');
SELECT pg_temp.chk('T13 reject sem reason_id -> invalid', pg_temp.refused('invalid', 'Informe o motivo da rejeição.') AND pg_temp.proc() = 2);

-- T14 reject com motivo inexistente -> invalid
SELECT pg_temp.call('rejecter', '{"action":"reject","expected_from":2,"reason_id":1234}');
SELECT pg_temp.chk('T14 reject motivo inexistente -> invalid', pg_temp.refused('invalid') AND pg_temp.proc() = 2);

-- T14b reject com motivo 99 ("Outro") sem notes (ou só espaços) -> invalid
SELECT pg_temp.call('rejecter', '{"action":"reject","expected_from":2,"reason_id":99}');
SELECT pg_temp.chk('T14b reject 99 sem notes -> invalid', pg_temp.refused('invalid', 'Descreva o motivo da rejeição.') AND pg_temp.proc() = 2);
SELECT pg_temp.call('rejecter', '{"action":"reject","expected_from":2,"reason_id":99,"notes":"   "}');
SELECT pg_temp.chk('T14c reject 99 com notes em branco -> invalid', pg_temp.refused('invalid', 'Descreva o motivo da rejeição.') AND pg_temp.proc() = 2);

-- T15 reject por usuário comum -> forbidden
SELECT pg_temp.call('plain', '{"action":"reject","expected_from":2,"reason_id":1}');
SELECT pg_temp.chk('T15 reject (plain) -> forbidden', pg_temp.refused('forbidden') AND pg_temp.proc() = 2);

-- T16 approve 2->5 pelo gestor (sem movimentação): ok
SELECT pg_temp.reset(2);
SELECT pg_temp.call('manager', '{"action":"approve","expected_from":2}');
SELECT pg_temp.chk('T16 approve 2->5 (gestor) ok', pg_temp.ok() AND pg_temp.proc() = 5
    AND (SELECT approved_user_id = pg_temp.uid('manager') AND approved_at IS NOT NULL
           FROM public.orders_visits_assets WHERE id = pg_temp.ova())
    AND EXISTS (SELECT 1 FROM public.orders_visits_assets_processing_logs l
                 WHERE l.ova_id = pg_temp.ova() AND l.action = 'approve'
                   AND l.asset_snapshot IS NULL AND l.asset_applied IS NULL)
    AND pg_temp.counters_ok());

-- T17 reopen 5->2 pelo gestor (aprovação sem movimentação): ok, approved_* limpos
SELECT pg_temp.call('manager', '{"action":"reopen","expected_from":5}');
SELECT pg_temp.chk('T17 reopen 5->2 (gestor) ok', pg_temp.ok() AND pg_temp.proc() = 2
    AND (SELECT approved_user_id IS NULL AND approved_at IS NULL
           FROM public.orders_visits_assets WHERE id = pg_temp.ova()));

-- T18 approve por usuário comum / pelo revisor (não gestor) -> forbidden
SELECT pg_temp.reset(3);
SELECT pg_temp.call('plain', '{"action":"approve","expected_from":3}');
SELECT pg_temp.chk('T18 approve (plain) -> forbidden', pg_temp.refused('forbidden') AND pg_temp.proc() = 3);
SELECT pg_temp.call('reviewer', '{"action":"approve","expected_from":3}');
SELECT pg_temp.chk('T18b approve (reviewer não gestor) -> forbidden', pg_temp.refused('forbidden') AND pg_temp.proc() = 3);

-- T19 approve a partir de 1 -> invalid
SELECT pg_temp.reset(1);
SELECT pg_temp.call('manager', '{"action":"approve","expected_from":1}');
SELECT pg_temp.chk('T19 approve de 1 -> invalid', pg_temp.refused('invalid') AND pg_temp.proc() = 1);

-- T20 reopen por usuário comum -> forbidden; reopen de 2 -> invalid
SELECT pg_temp.reset(5);
SELECT pg_temp.call('plain', '{"action":"reopen","expected_from":5}');
SELECT pg_temp.chk('T20 reopen (plain) -> forbidden', pg_temp.refused('forbidden') AND pg_temp.proc() = 5);
SELECT pg_temp.reset(2);
SELECT pg_temp.call('manager', '{"action":"reopen","expected_from":2}');
SELECT pg_temp.chk('T20b reopen de 2 -> invalid', pg_temp.refused('invalid') AND pg_temp.proc() = 2);

-- T21 admin aprova (passa no papel de gestor)
SELECT pg_temp.reset(3);
SELECT pg_temp.call('admin', '{"action":"approve","expected_from":3}');
SELECT pg_temp.chk('T21 approve (admin) ok', pg_temp.ok() AND pg_temp.proc() = 5);

-- ── S) Escopo de clientes: usuário restrito fora do escopo -> forbidden ──────
-- A RPC é SECURITY DEFINER (ignora client_scope_all) e repete a regra da policy.
SELECT pg_temp.reset(1);
SELECT pg_temp.call('outsider', '{"action":"report","expected_from":1}');
SELECT pg_temp.chk('S1 report fora do escopo -> forbidden',
    pg_temp.refused('forbidden', 'Relatório fora do seu escopo de clientes.')
    AND pg_temp.proc() = 1
    AND NOT EXISTS (SELECT 1 FROM public.orders_visits_assets_processing_logs l
                     WHERE l.ova_id = pg_temp.ova() AND l.user_id = pg_temp.uid('outsider')));
SELECT pg_temp.reset(2);
SELECT pg_temp.call('outsider', '{"action":"reject","expected_from":2,"reason_id":1}');
SELECT pg_temp.chk('S2 reject fora do escopo -> forbidden',
    pg_temp.refused('forbidden', 'Relatório fora do seu escopo de clientes.') AND pg_temp.proc() = 2);

-- ── C) Conflito: expected_from diferente da etapa atual ─────────────────────
SELECT pg_temp.reset(2);
SELECT pg_temp.call('reviewer', '{"action":"review","expected_from":3}');
SELECT pg_temp.chk('C1 expected_from=3 com etapa 2 -> conflict',
    pg_temp.refused('conflict', 'O relatório mudou de etapa. Recarregue para ver a situação atual.')
    AND pg_temp.proc() = 2);

-- ── I) Idempotência por client_uuid (duplo toque) ───────────────────────────
-- Esperado: 2ª chamada devolve success=true 'Já processado.'; 1 log e 1 notificação.
SELECT pg_temp.reset(2);
SELECT pg_temp.call('rejecter', '{"action":"reject","expected_from":2,"reason_id":2,"client_uuid":"11111111-1111-4111-8111-111111111111"}');
SELECT pg_temp.chk('I1 1ª chamada ok', pg_temp.ok() AND pg_temp.proc() = 4);
SELECT pg_temp.call('rejecter', '{"action":"reject","expected_from":2,"reason_id":2,"client_uuid":"11111111-1111-4111-8111-111111111111"}');
SELECT pg_temp.chk('I2 reenvio -> Já processado', pg_temp.ok() AND pg_temp.last()->>'message' = 'Já processado.'
    AND pg_temp.proc() = 4);
SELECT pg_temp.chk('I3 só 1 log com o client_uuid', (
    SELECT count(*) FROM public.orders_visits_assets_processing_logs
     WHERE client_uuid = '11111111-1111-4111-8111-111111111111') = 1, NULL);
SELECT pg_temp.chk('I4 só 1 notificação (body = motivo 2)', (
    SELECT count(*) FROM public.users_notifications n
     WHERE n.type = 'ova_rejected' AND n.ov_id = pg_temp.ov() AND n.user_id_to = pg_temp.uid('leader')
       AND n.body = (SELECT description FROM public.cfg_orders_visits_assets_rejection_reasons WHERE id = 2)) = 1, NULL);

-- ── N) Falha da notificação não desfaz a rejeição ───────────────────────────
-- Simulação sem DDL: users_notifications.user_id_to tem FK para users, mas
-- orders_visits_assets.reported_user_id não tem. Com um reported_user_id
-- inexistente o INSERT da notificação falha (o mesmo caminho de um erro do
-- webhook do n8n). Esperado: success=true, OVA=4, log 'reject' gravado,
-- nenhuma notificação para esse id (o WARNING aparece no log do Postgres).
SELECT pg_temp.reset(2);
UPDATE public.orders_visits_assets SET reported_user_id = -987654 WHERE id = pg_temp.ova();
SELECT pg_temp.call('rejecter', '{"action":"reject","expected_from":2,"reason_id":3,"client_uuid":"22222222-2222-4222-8222-222222222222"}');
SELECT pg_temp.chk('N1 notificação falha -> rejeição continua gravada', pg_temp.ok() AND pg_temp.proc() = 4
    AND (SELECT disapproved_reason_id = 3 FROM public.orders_visits_assets WHERE id = pg_temp.ova())
    AND EXISTS (SELECT 1 FROM public.orders_visits_assets_processing_logs
                 WHERE client_uuid = '22222222-2222-4222-8222-222222222222' AND action = 'reject')
    AND NOT EXISTS (SELECT 1 FROM public.users_notifications WHERE user_id_to = -987654));
-- (Caminho feliz — rejeição com notificação gravada — já coberto em T12/T12b e I4.)

-- ── M) Movimentação: aprovar / estornar ─────────────────────────────────────
-- M1 aprovar movido: OVA=5 E assets atualizado (prioridade, comentário, status_at);
--    log approve com asset_snapshot (valores antigos) e asset_applied (novos);
--    after_status_at do OVA = COALESCE(ov_ended_at, agora).
SELECT pg_temp.reset(2);
SELECT pg_temp.set_moved();
SELECT pg_temp.call('manager', '{"action":"approve","expected_from":2}');
SELECT pg_temp.chk('M1 aprovar movido: OVA=5 e assets atualizado', pg_temp.ok() AND pg_temp.proc() = 5
    AND (SELECT a.priority_id = CASE WHEN a0.priority_id = 1 THEN 2 ELSE 1 END
                AND a.comments = 'CHK comentário da movimentação'
                AND a.status_at = COALESCE(v.ov_ended_at, TIMEZONE('America/Sao_Paulo', CURRENT_TIMESTAMP))
                AND a.unit_id IS NOT DISTINCT FROM a0.unit_id
                AND a.status_id IS NOT DISTINCT FROM a0.status_id
           FROM public.assets a, pg_temp.chk_asset0 a0, public.orders_visits v
          WHERE a.id = a0.id AND v.id = pg_temp.ov())
    AND (SELECT ova.after_status_at = COALESCE(v.ov_ended_at, TIMEZONE('America/Sao_Paulo', CURRENT_TIMESTAMP))
           FROM public.orders_visits_assets ova JOIN public.orders_visits v ON v.id = ova.ov_id
          WHERE ova.id = pg_temp.ova()));
SELECT pg_temp.chk('M1b snapshot/applied só com as colunas alteradas', (
    SELECT (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(l.asset_snapshot) k) = ARRAY['comments','priority_id','status_at']
       AND (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(l.asset_applied) k) = ARRAY['comments','priority_id','status_at']
       AND l.asset_snapshot->>'comments' IS NOT DISTINCT FROM (SELECT comments FROM pg_temp.chk_asset0)
       AND l.asset_applied->>'comments' = 'CHK comentário da movimentação'
      FROM public.orders_visits_assets_processing_logs l
     WHERE l.ova_id = pg_temp.ova() AND l.action = 'approve'
     ORDER BY l.id DESC LIMIT 1), NULL);

-- M2 estorno do movido: ativo volta ao asset_snapshot (inclusive comments),
--    NÃO ao before_* do OVA; OVA=2 sem approved_*.
SELECT pg_temp.call('manager', '{"action":"reopen","expected_from":5}');
SELECT pg_temp.chk('M2 estorno movido ok: ativo = snapshot', pg_temp.ok() AND pg_temp.proc() = 2
    AND (SELECT a.priority_id IS NOT DISTINCT FROM a0.priority_id
                AND a.comments IS NOT DISTINCT FROM a0.comments
                AND a.status_at IS NOT DISTINCT FROM a0.status_at
                AND a.comments IS DISTINCT FROM 'CHK before_comments (não deve voltar no estorno)'
           FROM public.assets a, pg_temp.chk_asset0 a0 WHERE a.id = a0.id)
    AND (SELECT approved_user_id IS NULL AND approved_at IS NULL
           FROM public.orders_visits_assets WHERE id = pg_temp.ova()));

-- M3 ativo mudou entre a inclusão na visita e a aprovação: o estorno volta ao
--    valor da hora da APROVAÇÃO ('CHK entre'), não ao before_* nem ao início.
SELECT pg_temp.reset(2);
SELECT pg_temp.set_moved();
UPDATE public.assets SET comments = 'CHK entre inclusão e aprovação', priority_id = 3 WHERE id = pg_temp.asset_id();
SELECT pg_temp.call('admin', '{"action":"approve","expected_from":2}');
SELECT pg_temp.call('admin', '{"action":"reopen","expected_from":5}');
SELECT pg_temp.chk('M3 estorno volta ao valor da hora da aprovação', pg_temp.ok() AND pg_temp.proc() = 2
    AND (SELECT a.comments = 'CHK entre inclusão e aprovação' AND a.priority_id = 3
           FROM public.assets a WHERE a.id = pg_temp.asset_id()));

-- M4 aprovação de movido ANTERIOR a esta migration (sem log/snapshot):
--    estorno recusado com a mensagem de aprovação antiga; nada muda.
SELECT pg_temp.reset(5);
SELECT pg_temp.set_moved();
UPDATE public.orders_visits_assets SET approved_user_id = pg_temp.uid('manager'),
       approved_at = TIMESTAMP '2026-01-01 10:00:00' WHERE id = pg_temp.ova();
SELECT pg_temp.call('manager', '{"action":"reopen","expected_from":5}');
SELECT pg_temp.chk('M4 aprovação antiga sem snapshot -> estorno recusado',
    pg_temp.refused('invalid', 'Aprovação antiga sem registro dos dados anteriores do ativo; ajuste o ativo manualmente.')
    AND pg_temp.proc() = 5
    AND (SELECT approved_at = TIMESTAMP '2026-01-01 10:00:00' FROM public.orders_visits_assets WHERE id = pg_temp.ova()));

-- M5 estorno com o ativo movimentado DEPOIS da aprovação: recusa, nada muda.
SELECT pg_temp.reset(2);
SELECT pg_temp.set_moved();
SELECT pg_temp.call('manager', '{"action":"approve","expected_from":2}');
UPDATE public.assets SET comments = 'CHK movido depois por outra visita' WHERE id = pg_temp.asset_id();
SELECT pg_temp.call('manager', '{"action":"reopen","expected_from":5}');
SELECT pg_temp.chk('M5 ativo movido depois -> estorno recusado, nada muda',
    pg_temp.refused('invalid', 'O ativo já foi movimentado depois desta aprovação; o estorno não pode desfazer a movimentação.')
    AND pg_temp.proc() = 5
    AND (SELECT a.comments = 'CHK movido depois por outra visita'
                AND a.priority_id = CASE WHEN a0.priority_id = 1 THEN 2 ELSE 1 END
           FROM public.assets a, pg_temp.chk_asset0 a0 WHERE a.id = a0.id)
    AND NOT EXISTS (SELECT 1 FROM public.orders_visits_assets_processing_logs l
                     WHERE l.ova_id = pg_temp.ova() AND l.action = 'reopen'
                       AND l.id > (SELECT max(id) FROM public.orders_visits_assets_processing_logs
                                    WHERE ova_id = pg_temp.ova() AND action = 'approve')));

-- M6 falha no meio da aprovação de movido (FK de assets.unit_asset_tag_id):
--    OVA e assets mudam juntos ou nada muda. Esperado: success=false; OVA=2;
--    approved_* nulos; ativo como antes; nenhum log novo.
SELECT pg_temp.reset(2);
SELECT pg_temp.set_moved();
UPDATE public.orders_visits_assets SET after_unit_asset_tag_id = -987654 WHERE id = pg_temp.ova();
CREATE TEMP TABLE chk_n ON COMMIT DROP AS SELECT pg_temp.nlogs() AS n;
SELECT pg_temp.call('manager', '{"action":"approve","expected_from":2}');
SELECT pg_temp.chk('M6 falha no meio -> nada muda', NOT pg_temp.ok() AND pg_temp.proc() = 2
    AND (SELECT approved_at IS NULL FROM public.orders_visits_assets WHERE id = pg_temp.ova())
    AND (SELECT a.comments IS NOT DISTINCT FROM a0.comments AND a.priority_id IS NOT DISTINCT FROM a0.priority_id
           FROM public.assets a, pg_temp.chk_asset0 a0 WHERE a.id = a0.id)
    AND pg_temp.nlogs() = (SELECT n FROM chk_n));
UPDATE public.orders_visits_assets SET after_unit_asset_tag_id = NULL WHERE id = pg_temp.ova();

-- M7 after_unit_asset_tag_id = 0 (default da coluna) = "não informado": a
--    aprovação de movido conclui, a tag do ativo não muda e a coluna não entra
--    em asset_snapshot/asset_applied.
SELECT pg_temp.reset(2);
SELECT pg_temp.set_moved();
UPDATE public.orders_visits_assets SET after_unit_asset_tag_id = 0 WHERE id = pg_temp.ova();
SELECT pg_temp.call('manager', '{"action":"approve","expected_from":2}');
SELECT pg_temp.chk('M7 after_unit_asset_tag_id=0 ignorado', pg_temp.ok() AND pg_temp.proc() = 5
    AND (SELECT a.unit_asset_tag_id IS NOT DISTINCT FROM a0.unit_asset_tag_id
           FROM public.assets a, pg_temp.chk_asset0 a0 WHERE a.id = a0.id)
    AND (SELECT NOT (l.asset_snapshot ? 'unit_asset_tag_id') AND NOT (l.asset_applied ? 'unit_asset_tag_id')
           FROM public.orders_visits_assets_processing_logs l
          WHERE l.ova_id = pg_temp.ova() AND l.action = 'approve'
          ORDER BY l.id DESC LIMIT 1));
UPDATE public.orders_visits_assets SET after_unit_asset_tag_id = NULL WHERE id = pg_temp.ova();

-- ── R) Visita aprovada / OVA arquivado / OVA excluído recusam tudo ──────────
SELECT pg_temp.reset(2);
UPDATE public.orders_visits SET ov_approved_at = TIMEZONE('America/Sao_Paulo', CURRENT_TIMESTAMP) WHERE id = pg_temp.ov();
SELECT pg_temp.call('admin', '{"action":"review","expected_from":2}');
SELECT pg_temp.chk('R1 visita aprovada -> invalid', pg_temp.refused('invalid') AND pg_temp.proc() = 2);
SELECT pg_temp.reset(5);
UPDATE public.orders_visits_assets SET is_filed = true WHERE id = pg_temp.ova();
SELECT pg_temp.call('admin', '{"action":"reopen","expected_from":5}');
SELECT pg_temp.chk('R2 OVA arquivado -> invalid', pg_temp.refused('invalid') AND pg_temp.proc() = 5);
SELECT pg_temp.reset(2);
UPDATE public.orders_visits_assets SET is_deleted = true WHERE id = pg_temp.ova();
SELECT pg_temp.call('admin', '{"action":"review","expected_from":2}');
SELECT pg_temp.chk('R3 OVA excluído -> invalid', pg_temp.refused('invalid') AND pg_temp.proc() = 2);
UPDATE public.orders_visits_assets SET is_deleted = false WHERE id = pg_temp.ova();

-- ── F) Arquivar visita (trigger tgr_orders_visits_file_assets) ──────────────
-- Distribui as 5 etapas entre TODOS os ativos da visita; o 1º aprovado já vem
-- is_filed = true (arquivado antes). Só os aprovados não arquivados viram
-- is_filed, com log 'file'; o resto não muda; contadores = fórmula.
CREATE FUNCTION pg_temp.spread_stages() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_temp.reset(5);
    UPDATE public.orders_visits_assets ova
       SET processing_id = s.p, is_filed = false, filed_user_id = NULL, filed_at = NULL
      FROM (SELECT id, ((row_number() OVER (ORDER BY id) - 1) % 5 + 1)::int AS p
              FROM public.orders_visits_assets WHERE ov_id = pg_temp.ov()) s
     WHERE ova.id = s.id;
    -- o ativo de teste fica aprovado e não arquivado
    UPDATE public.orders_visits_assets SET processing_id = 5 WHERE id = pg_temp.ova();
    -- um aprovado já arquivado antes (o de menor id entre os aprovados, se houver outro)
    UPDATE public.orders_visits_assets SET is_filed = true,
           filed_at = TIMESTAMP '2026-01-01 08:00:00'
     WHERE id = (SELECT min(id) FROM public.orders_visits_assets
                  WHERE ov_id = pg_temp.ov() AND processing_id = 5 AND id <> pg_temp.ova());
END $$;

-- Como authenticated não enxerga as tabelas temporárias do postgres, os ids
-- usados dentro do SET LOCAL ROLE vão em GUCs da transação.
SELECT set_config('chk.ov', pg_temp.ov()::text, true),
       set_config('chk.admin_id', pg_temp.uid('admin')::text, true);

CREATE TEMP TABLE chk_before ON COMMIT DROP AS
    SELECT id, processing_id, is_filed FROM public.orders_visits_assets WHERE false;

-- F1 caminho do APK atual, COM autoria (fileOrderVisit), como authenticated:
--    o UPDATE conclui sem erro; aprovados não arquivados -> is_filed, filed_user_id
--    = autor, filed_at = ov_approved_filed_at; 1 log 'file' por ativo; demais
--    intactos; o já arquivado mantém filed_at antigo; contadores batem.
SELECT pg_temp.spread_stages();
TRUNCATE chk_before;
INSERT INTO chk_before SELECT id, processing_id, COALESCE(is_filed, false)
  FROM public.orders_visits_assets WHERE ov_id = pg_temp.ov();
SELECT pg_temp.as_user('admin');
SET LOCAL ROLE authenticated;
UPDATE public.orders_visits
   SET ov_is_filed = true,
       ov_approved_filed_user_id = current_setting('chk.admin_id')::bigint,
       ov_approved_filed_at = TIMESTAMP '2026-11-20 15:30:00'
 WHERE id = current_setting('chk.ov')::bigint;
RESET ROLE;
SELECT pg_temp.as_user(NULL);
SELECT pg_temp.chk('F1a UPDATE do APK (com autoria) arquivou a visita',
    (SELECT ov_is_filed FROM public.orders_visits WHERE id = pg_temp.ov()), NULL);
SELECT pg_temp.chk('F1b só aprovados não arquivados viraram is_filed, com autoria', NOT EXISTS (
    SELECT 1 FROM public.orders_visits_assets ova JOIN chk_before b ON b.id = ova.id
     WHERE COALESCE(ova.is_filed, false) IS DISTINCT FROM (b.is_filed OR b.processing_id = 5)
        OR ova.processing_id IS DISTINCT FROM b.processing_id
        OR (b.processing_id = 5 AND NOT b.is_filed
            AND (ova.filed_user_id IS DISTINCT FROM pg_temp.uid('admin')
                 OR ova.filed_at IS DISTINCT FROM TIMESTAMP '2026-11-20 15:30:00'))
        OR (b.is_filed AND ova.filed_at IS DISTINCT FROM TIMESTAMP '2026-01-01 08:00:00')), NULL);
SELECT pg_temp.chk('F1c 1 log file por ativo arquivado agora', (
    SELECT count(*) FROM public.orders_visits_assets_processing_logs l
     WHERE l.ov_id = pg_temp.ov() AND l.action = 'file' AND l.user_id = pg_temp.uid('admin'))
    = (SELECT count(*) FROM chk_before WHERE processing_id = 5 AND NOT is_filed), NULL);
SELECT pg_temp.chk('F1d contadores = fórmula de syncOrderVisitAssetsProcessing', pg_temp.counters_ok(), NULL);

-- F2 visita arquivada recusa todas as ações (mesmo para o admin)
SELECT pg_temp.call('admin', '{"action":"reopen","expected_from":5}');
SELECT pg_temp.chk('F2a visita arquivada: reopen -> invalid', pg_temp.refused('invalid'));
UPDATE public.orders_visits_assets SET processing_id = 2, is_filed = false WHERE id = pg_temp.ova();
SELECT pg_temp.call('admin', '{"action":"review","expected_from":2}');
SELECT pg_temp.chk('F2b visita arquivada: review -> invalid', pg_temp.refused('invalid') AND pg_temp.proc() = 2);
SELECT pg_temp.call('admin', '{"action":"approve","expected_from":2}');
SELECT pg_temp.chk('F2c visita arquivada: approve -> invalid', pg_temp.refused('invalid') AND pg_temp.proc() = 2);

-- F3 caminho do APK SEM as colunas de autoria (UPDATE só de ov_is_filed):
--    conclui sem erro; filed_user_id NULL, filed_at = agora (São Paulo);
--    logs 'file' com user_id NULL; contadores batem.
SELECT pg_temp.spread_stages();
TRUNCATE chk_before;
INSERT INTO chk_before SELECT id, processing_id, COALESCE(is_filed, false)
  FROM public.orders_visits_assets WHERE ov_id = pg_temp.ov();
SELECT pg_temp.as_user('admin');
SET LOCAL ROLE authenticated;
UPDATE public.orders_visits SET ov_is_filed = true
 WHERE id = current_setting('chk.ov')::bigint;
RESET ROLE;
SELECT pg_temp.as_user(NULL);
SELECT pg_temp.chk('F3a UPDATE do APK (sem autoria) arquivou a visita',
    (SELECT ov_is_filed FROM public.orders_visits WHERE id = pg_temp.ov()), NULL);
SELECT pg_temp.chk('F3b aprovados arquivados com filed_user_id NULL e filed_at = agora', NOT EXISTS (
    SELECT 1 FROM public.orders_visits_assets ova JOIN chk_before b ON b.id = ova.id
     WHERE COALESCE(ova.is_filed, false) IS DISTINCT FROM (b.is_filed OR b.processing_id = 5)
        OR (b.processing_id = 5 AND NOT b.is_filed
            AND (ova.filed_user_id IS NOT NULL
                 OR ova.filed_at IS DISTINCT FROM TIMEZONE('America/Sao_Paulo', CURRENT_TIMESTAMP)))), NULL);
SELECT pg_temp.chk('F3c logs file com user_id NULL', (
    SELECT count(*) FROM public.orders_visits_assets_processing_logs l
     WHERE l.ov_id = pg_temp.ov() AND l.action = 'file' AND l.user_id IS NULL)
    = (SELECT count(*) FROM chk_before WHERE processing_id = 5 AND NOT is_filed), NULL);
SELECT pg_temp.chk('F3d contadores = fórmula', pg_temp.counters_ok(), NULL);

-- F4 UPDATE que não muda ov_is_filed (já true -> true) não dispara de novo:
--    nenhum log 'file' novo.
CREATE TEMP TABLE chk_nf ON COMMIT DROP AS
    SELECT count(*) AS n FROM public.orders_visits_assets_processing_logs WHERE ov_id = pg_temp.ov() AND action = 'file';
UPDATE public.orders_visits SET ov_is_filed = true WHERE id = pg_temp.ov();
SELECT pg_temp.chk('F4 true->true não gera logs novos', (
    SELECT count(*) FROM public.orders_visits_assets_processing_logs WHERE ov_id = pg_temp.ov() AND action = 'file')
    = (SELECT n FROM chk_nf), NULL);

-- ── Resultado ────────────────────────────────────────────────────────────────
-- psql: o SELECT abaixo lista cada cenário.
SELECT n, cenario, ok, CASE WHEN ok THEN NULL ELSE detalhe END AS detalhe
  FROM chk_result ORDER BY n;

-- SQL Editor do Studio (mostra só o último resultado): o bloco abaixo TERMINA
-- SEMPRE COM ERRO DE PROPÓSITO. O erro aborta a transação (garante que nada
-- é gravado) e a mensagem traz o resumo: "CHECKS: X de Y ok" e, se houver,
-- a lista dos cenários que falharam com o retorno da RPC.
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
