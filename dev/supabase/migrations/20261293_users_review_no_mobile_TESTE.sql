-- Teste da 20261293 (inclui o da 20261292). NÃO grava nada: tudo é desfeito. Sucesso = nenhum erro.
-- Rode o arquivo INTEIRO de uma vez: um trecho sem o BEGIN alteraria dados reais.
-- Precisa de uma empresa com pelo menos 5 usuários comuns com login e outra com 1.
BEGIN;

CREATE FUNCTION pg_temp.login(p_id bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_uuid text; v_email text;
BEGIN
    SELECT uuid::text, email INTO v_uuid, v_email FROM public.users WHERE id = p_id;
    PERFORM set_config('request.jwt.claim.sub', COALESCE(v_uuid, ''), true);
    PERFORM set_config('request.jwt.claims',
        CASE WHEN v_uuid IS NULL THEN '' ELSE jsonb_build_object('sub', v_uuid, 'email', v_email, 'role', 'authenticated')::text END, true);
END $$;

-- Roda p_sql como p_as e compara com o código esperado ('OK' = sem erro).
CREATE FUNCTION pg_temp.expect(p_case text, p_as bigint, p_sql text, p_expected text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_got text := 'OK'; v_msg text := '';
BEGIN
    PERFORM pg_temp.login(p_as);
    BEGIN
        EXECUTE p_sql;
    EXCEPTION WHEN OTHERS THEN
        v_got := SQLSTATE; v_msg := SQLERRM;
    END;
    PERFORM pg_temp.login(NULL);
    IF v_got <> p_expected THEN
        RAISE EXCEPTION 'TESTE falhou (%): esperava %, veio % %', p_case, p_expected, v_got, v_msg;
    END IF;
END $$;

CREATE FUNCTION pg_temp.check(p_case text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'TESTE falhou: %', p_case; END IF;
END $$;

DO $$
DECLARE
    v_company bigint; v_ids bigint[]; v_other bigint;
    a bigint; b bigint; c bigint; d bigint; adm bigint; ext bigint; sup bigint;
    t1 bigint; t2 bigint; t_off bigint; t_ext bigint; v1 bigint; v_off bigint; v_ext bigint;
    r record; u record; v_n int; v_txt text[]; v_dept bigint;
    v_ver text; v_new text;
    v_now timestamp := timezone('America/Sao_Paulo', now());
    c_save constant text := 'SELECT public.fn_users_review_save(%1$s, %2$s, %3$s, %4$s, %5$L, %6$L, %7$L, %8$L, false, public.fn_users_review_version(%1$s))';
BEGIN
    PERFORM pg_temp.login(NULL);

    SELECT x.company_id, x.ids INTO v_company, v_ids
      FROM (SELECT t.company_id, (array_agg(z.id ORDER BY z.id))[1:5] AS ids, count(*) AS n
              FROM public.users z JOIN public.cfg_teams t ON t.id = z.team_id
             WHERE z.status_id = 2 AND z.uuid IS NOT NULL
               AND NOT COALESCE(z.is_admin, false) AND NOT COALESCE(z.is_admin_super, false)
             GROUP BY t.company_id) x
     WHERE x.n >= 5 ORDER BY x.n DESC LIMIT 1;
    SELECT z.id, t.company_id, t.id INTO ext, v_other, t_ext FROM public.users z JOIN public.cfg_teams t ON t.id = z.team_id
     WHERE t.company_id <> v_company AND z.uuid IS NOT NULL AND NOT COALESCE(z.is_admin_super, false) LIMIT 1;
    SELECT z.id INTO sup FROM public.users z WHERE z.is_admin_super AND z.uuid IS NOT NULL LIMIT 1;
    IF v_ids IS NULL OR ext IS NULL OR sup IS NULL THEN
        RAISE EXCEPTION 'TESTE incompleto: faltam usuários para montar o cenário.';
    END IF;
    a := v_ids[1]; b := v_ids[2]; c := v_ids[3]; d := v_ids[4]; adm := v_ids[5];

    -- Cenário próprio: equipes e veículos novos, para não depender dos dados reais.
    SELECT t.department_id INTO v_dept FROM public.cfg_teams t WHERE t.company_id = v_company LIMIT 1;
    INSERT INTO public.cfg_teams (code, description, department_id, company_id, is_available)
    VALUES ('ZT1', 'Teste 1', v_dept, v_company, true) RETURNING id INTO t1;
    INSERT INTO public.cfg_teams (code, description, department_id, company_id, is_available)
    VALUES ('ZT2', 'Teste 2', v_dept, v_company, true) RETURNING id INTO t2;
    INSERT INTO public.cfg_teams (code, description, department_id, company_id, is_available)
    VALUES ('ZT3', 'Teste 3', v_dept, v_company, false) RETURNING id INTO t_off;
    INSERT INTO public.vehicles (company_id, plates, description, is_available) VALUES (v_company, 'ZZT1A11', 'Teste', true) RETURNING id INTO v1;
    INSERT INTO public.vehicles (company_id, plates, description, is_available) VALUES (v_company, 'ZZT2A22', 'Teste', false) RETURNING id INTO v_off;
    INSERT INTO public.vehicles (company_id, plates, description, is_available) VALUES (v_other, 'ZZT3A33', 'Teste', true) RETURNING id INTO v_ext;

    UPDATE public.users SET is_admin = true WHERE id IN (adm, ext);
    UPDATE public.users
       SET team_id = t1, team_id_previous = NULL, status_id = 2, vehicle_id = NULL, is_team_leader = (id = a),
           is_ov_in_progress = false, ov_id_in_progress = NULL, mobile = '5199999' || lpad((id % 10000)::text, 4, '0'),
           work_regime = 'SEG_SEX', shift_reference_date = NULL, shift_start = '08:00', shift_end = '18:00'
     WHERE id IN (a, b, c, d, adm);
    DELETE FROM public.users_mobile_verifications WHERE user_id IN (a, b, c, d, adm);
    INSERT INTO public.users_mobile_verifications (user_id, mobile_digits, whatsapp_jid, verified_at, verified_by, is_self)
    SELECT z.id, public.fn_mobile_digits(z.mobile), 'x@s.whatsapp.net', v_now, z.id, true FROM public.users z WHERE z.id IN (a, b, c, d);
    DELETE FROM public.users_reviews WHERE user_id IN (a, b, c, d, adm);
    DELETE FROM public.users_reviews_events WHERE user_id IN (a, b, c, d, adm);

    -- 1) Quem lê o quadro
    PERFORM pg_temp.expect('comum lê', b, 'SELECT * FROM public.fn_users_review_board()', '42501');
    PERFORM pg_temp.expect('comum lê equipes', b, 'SELECT * FROM public.fn_users_review_teams()', '42501');
    PERFORM pg_temp.expect('admin em outra empresa', adm, format('SELECT * FROM public.fn_users_review_board(%s)', v_other), '42501');
    PERFORM pg_temp.expect('admin na própria empresa', adm, format('SELECT * FROM public.fn_users_review_board(%s)', v_company), 'OK');
    UPDATE public.users SET status_id = 1 WHERE id = c;
    UPDATE public.users SET status_id = 3 WHERE id = d;
    PERFORM pg_temp.login(adm);
    SELECT count(*) INTO v_n FROM public.fn_users_review_board() x WHERE x.user_id IN (a, b, c, d, adm);
    PERFORM pg_temp.check('quadro com as três situações', v_n = 5);
    PERFORM pg_temp.check('quadro só da empresa, sem super', NOT EXISTS (
        SELECT 1 FROM public.fn_users_review_board() x JOIN public.users z ON z.id = x.user_id LEFT JOIN public.cfg_teams t ON t.id = z.team_id
         WHERE z.is_admin_super OR COALESCE(t.company_id, z.company_id) IS DISTINCT FROM v_company));
    PERFORM pg_temp.check('quem sou eu', (SELECT x.is_self AND x.is_admin FROM public.fn_users_review_board() x WHERE x.user_id = adm));
    PERFORM pg_temp.check('equipes, com a inativa marcada',
        (SELECT count(*) FILTER (WHERE x.is_available) = 2 AND count(*) = 3 FROM public.fn_users_review_teams() x WHERE x.team_id IN (t1, t2, t_off)));
    PERFORM pg_temp.login(sup);
    PERFORM pg_temp.check('super vê a empresa pedida', EXISTS (SELECT 1 FROM public.fn_users_review_board(v_other) x WHERE x.user_id = ext));
    PERFORM pg_temp.login(NULL);
    UPDATE public.users SET status_id = 2 WHERE id IN (c, d);
    DELETE FROM public.users_reviews_events WHERE user_id IN (a, b, c, d, adm);

    -- 2) Mover
    PERFORM pg_temp.expect('comum move', b, format('SELECT public.fn_users_review_move(%1$s, %2$s, public.fn_users_review_version(%1$s))', c, t2), '42501');
    PERFORM pg_temp.expect('admin de outra empresa move', ext, format('SELECT public.fn_users_review_move(%1$s, %2$s, public.fn_users_review_version(%1$s))', c, t2), '42501');
    PERFORM pg_temp.expect('mover super', adm, format('SELECT public.fn_users_review_move(%1$s, %2$s, public.fn_users_review_version(%1$s))', sup, t2), '42501');
    PERFORM pg_temp.expect('mover', adm, format('SELECT public.fn_users_review_move(%1$s, %2$s, public.fn_users_review_version(%1$s))', b, t2), 'OK');
    SELECT * INTO u FROM public.users WHERE id = b;
    PERFORM pg_temp.check('movido em definitivo', u.team_id = t2 AND u.team_id_previous IS NULL);
    PERFORM pg_temp.check('evento da troca', EXISTS (SELECT 1 FROM public.users_reviews_events e
        WHERE e.user_id = b AND e.event = 'TEAM' AND e.from_value = t1::text AND e.to_value = t2::text AND e.actor_id = adm));
    UPDATE public.users SET team_id = t2, team_id_previous = t1 WHERE id = b;
    PERFORM pg_temp.login(adm);
    PERFORM pg_temp.check('empréstimo no quadro', (SELECT x.home_team_id = t1 AND x.home_team_name = 'Teste 1' FROM public.fn_users_review_board() x WHERE x.user_id = b));
    PERFORM pg_temp.expect('tornar definitivo', adm, format('SELECT public.fn_users_review_move(%1$s, %2$s, public.fn_users_review_version(%1$s))', b, t2), 'OK');
    SELECT * INTO u FROM public.users WHERE id = b;
    PERFORM pg_temp.check('tornar definitivo zera a origem', u.team_id = t2 AND u.team_id_previous IS NULL);
    UPDATE public.users SET team_id = t2, team_id_previous = t1 WHERE id = b;
    PERFORM pg_temp.expect('devolver', adm, format('SELECT public.fn_users_review_move(%1$s, %2$s, public.fn_users_review_version(%1$s))', b, t1), 'OK');
    SELECT * INTO u FROM public.users WHERE id = b;
    PERFORM pg_temp.check('devolvido', u.team_id = t1 AND u.team_id_previous IS NULL);
    PERFORM pg_temp.expect('equipe de outra empresa', adm, format('SELECT public.fn_users_review_move(%1$s, %2$s, public.fn_users_review_version(%1$s))', b, t_ext), '22023');
    PERFORM pg_temp.expect('equipe inativa', adm, format('SELECT public.fn_users_review_move(%1$s, %2$s, public.fn_users_review_version(%1$s))', b, t_off), '22023');
    PERFORM pg_temp.expect('sem equipe', adm, format('SELECT public.fn_users_review_move(%1$s, NULL, public.fn_users_review_version(%1$s))', b), '22023');
    UPDATE public.users SET status_id = 3 WHERE id = b;
    PERFORM pg_temp.expect('mover inativo', adm, format('SELECT public.fn_users_review_move(%1$s, %2$s, public.fn_users_review_version(%1$s))', b, t2), '22023');
    UPDATE public.users SET status_id = 2, is_ov_in_progress = true WHERE id = b;
    PERFORM pg_temp.expect('mover em visita', adm, format('SELECT public.fn_users_review_move(%1$s, %2$s, public.fn_users_review_version(%1$s))', b, t2), '23514');
    PERFORM pg_temp.expect('inativar em visita', adm, format('SELECT public.fn_users_review_inactivate(%s)', b), '23514');

    -- 3) Salvar a ficha (b ainda em visita)
    PERFORM pg_temp.expect('salvar outra equipe em visita', adm, format(c_save, b, t2, 'NULL', 'false', 'SEG_SEX', NULL, '08:00', '18:00'), '23514');
    PERFORM pg_temp.expect('salvar em visita sem mudar a equipe', adm, format(c_save, b, t1, 'NULL', 'false', 'SEG_SEX', '2026-12-01', '07:00', '17:00'), 'OK');
    SELECT * INTO u FROM public.users WHERE id = b;
    PERFORM pg_temp.check('segunda a sexta não guarda dia de referência', u.shift_reference_date IS NULL AND u.shift_start = '07:00');
    UPDATE public.users SET is_ov_in_progress = false, team_id_previous = t2 WHERE id = b;
    PERFORM pg_temp.expect('salvar emprestado', adm, format(c_save, b, t1, 'NULL', 'false', 'SEG_SEX', NULL, '07:00', '17:00'), 'OK');
    PERFORM pg_temp.check('salvar mantém o empréstimo', (SELECT team_id_previous = t2 FROM public.users WHERE id = b));
    PERFORM pg_temp.expect('comum salva', b, format(c_save, c, t1, 'NULL', 'false', 'SEG_SEX', NULL, '08:00', '18:00'), '42501');
    PERFORM pg_temp.expect('veículo e não usa', adm, format(c_save, a, t1, v1, 'true', 'SEG_SEX', NULL, '08:00', '18:00'), '22023');
    PERFORM pg_temp.expect('veículo indisponível', adm, format(c_save, a, t1, v_off, 'false', 'SEG_SEX', NULL, '08:00', '18:00'), '22023');
    PERFORM pg_temp.expect('veículo de outra empresa', adm, format(c_save, a, t1, v_ext, 'false', 'SEG_SEX', NULL, '08:00', '18:00'), '22023');
    PERFORM pg_temp.expect('regime inválido', adm, format(c_save, a, t1, 'NULL', 'false', 'XX', NULL, '08:00', '18:00'), '22023');
    UPDATE public.users SET vehicle_id = v_off WHERE id = a;
    PERFORM pg_temp.expect('veículo indisponível já gravado', adm, format(c_save, a, t1, v_off, 'false', 'SEG_SEX', NULL, '08:00', '18:00'), 'OK');
    PERFORM pg_temp.check('indisponível é pendência', public.fn_users_review_missing(a) = ARRAY['VEHICLE']);
    PERFORM pg_temp.expect('veículo', adm, format(c_save, a, t1, v1, 'false', 'SEG_SEX', NULL, '08:00', '18:00'), 'OK');
    PERFORM pg_temp.check('evento do veículo', EXISTS (SELECT 1 FROM public.users_reviews_events e
        WHERE e.user_id = a AND e.event = 'VEHICLE' AND e.from_value = v_off::text AND e.to_value = v1::text));
    UPDATE public.users SET vehicle_id = v1 WHERE id = c;
    PERFORM pg_temp.login(adm);
    SELECT * INTO r FROM public.fn_users_review_board() x WHERE x.user_id = a;
    PERFORM pg_temp.check('veículo no quadro', r.vehicle_label = 'ZZT1A11 - Teste' AND r.vehicle_shared_with =
        ARRAY[(SELECT COALESCE(NULLIF(name_short, ''), name_full)::text FROM public.users WHERE id = c)]);
    PERFORM pg_temp.login(NULL);

    -- 3b) Tela desatualizada: recusa e não desfaz o que outra pessoa mudou
    UPDATE public.users SET team_id = t1, team_id_previous = NULL WHERE id = d;
    PERFORM pg_temp.login(adm);
    SELECT x.version INTO v_ver FROM public.fn_users_review_board() x WHERE x.user_id = d;
    PERFORM pg_temp.check('versão do quadro', v_ver = public.fn_users_review_version(d));
    PERFORM pg_temp.login(NULL);
    UPDATE public.users SET team_id = t2, team_id_previous = t1 WHERE id = d;
    PERFORM pg_temp.expect('mover com quadro velho', adm, format('SELECT public.fn_users_review_move(%s, %s, %L)', d, t1, v_ver), '22023');
    PERFORM pg_temp.expect('mover sem versão', adm, format('SELECT public.fn_users_review_move(%s, %s, NULL)', d, t1), '22023');
    PERFORM pg_temp.expect('salvar com ficha velha', adm,
        format('SELECT public.fn_users_review_save(%s, %s, NULL, false, ''SEG_SEX'', NULL, ''08:00'', ''17:00'', false, %L)', d, t1, v_ver), '22023');
    PERFORM pg_temp.check('empréstimo preservado', (SELECT team_id = t2 AND team_id_previous = t1 AND shift_end = '18:00' FROM public.users WHERE id = d));
    PERFORM pg_temp.login(adm);
    v_ver := public.fn_users_review_version(d);
    v_new := public.fn_users_review_move(d, t1, v_ver);
    PERFORM pg_temp.check('mover devolve a versão nova', v_new <> v_ver AND v_new = public.fn_users_review_version(d));
    v_new := public.fn_users_review_save(d, t1, NULL, false, 'SEG_SEX', NULL, '08:00', '17:00', false, v_new);
    v_new := public.fn_users_review_save(d, t1, NULL, false, 'SEG_SEX', NULL, '08:00', '18:00', false, v_new);
    PERFORM pg_temp.check('salvar de novo com a versão devolvida', v_new = public.fn_users_review_version(d));
    PERFORM pg_temp.login(NULL);

    -- 4) O que falta
    PERFORM pg_temp.check('completo', public.fn_users_review_missing(a) = '{}' AND public.fn_users_review_missing(d) = '{}');
    UPDATE public.users SET vehicle_id = NULL WHERE id IN (a, c);
    PERFORM pg_temp.check('líder sem veículo; não líder pode', public.fn_users_review_missing(a) = ARRAY['VEHICLE'] AND public.fn_users_review_missing(c) = '{}');
    PERFORM pg_temp.expect('não usa veículo', adm, format(c_save, a, t1, 'NULL', 'true', 'SEG_SEX', NULL, '08:00', '18:00'), 'OK');
    PERFORM pg_temp.check('líder que não usa veículo', public.fn_users_review_missing(a) = '{}');
    UPDATE public.users SET work_regime = NULL WHERE id = c;
    PERFORM pg_temp.check('REGIME', public.fn_users_review_missing(c) = ARRAY['REGIME']);
    UPDATE public.users SET work_regime = '12X36' WHERE id = c;
    PERFORM pg_temp.check('REFERENCE', public.fn_users_review_missing(c) = ARRAY['REFERENCE']);
    UPDATE public.users SET shift_reference_date = '2026-12-01', shift_end = shift_start WHERE id = c;
    PERFORM pg_temp.check('SHIFT', public.fn_users_review_missing(c) = ARRAY['SHIFT']);
    UPDATE public.users SET shift_end = '18:00', team_id = t_off WHERE id = c;
    PERFORM pg_temp.check('TEAM', public.fn_users_review_missing(c) = ARRAY['TEAM']);
    UPDATE public.users SET team_id = t1, mobile = '51911112222' WHERE id = c;
    PERFORM pg_temp.check('MOBILE', public.fn_users_review_missing(c) = ARRAY['MOBILE']);

    -- 5) Confirmar (c continua sem celular verificado)
    PERFORM pg_temp.expect('comum confirma', b, format('SELECT * FROM public.fn_users_review_confirm(ARRAY[%s])', d), '42501');
    UPDATE public.users SET status_id = 1 WHERE id = b;
    PERFORM pg_temp.login(adm);
    CREATE TEMP TABLE confirmed ON COMMIT DROP AS SELECT * FROM public.fn_users_review_confirm(ARRAY[d, c, b, adm]);
    PERFORM pg_temp.check('completo confirmado', (SELECT x.is_confirmed AND x.missing = '{}' FROM confirmed x WHERE x.user_id = d));
    PERFORM pg_temp.check('incompleto devolvido', (SELECT NOT x.is_confirmed AND x.missing = ARRAY['MOBILE'] FROM confirmed x WHERE x.user_id = c));
    PERFORM pg_temp.check('em análise e administrador não', NOT EXISTS (SELECT 1 FROM confirmed x WHERE x.user_id IN (b, adm) AND x.is_confirmed));
    SELECT * INTO r FROM public.fn_users_review_board() x WHERE x.user_id = d;
    PERFORM pg_temp.check('confirmado no quadro', r.is_confirmed AND r.confirmed_at = v_now AND r.confirmed_by_name IS NOT NULL);
    PERFORM pg_temp.check('incompleto sem data', NOT EXISTS (SELECT 1 FROM public.users_reviews x WHERE x.user_id = c AND x.confirmed_at IS NOT NULL));
    PERFORM pg_temp.check('evento da confirmação', EXISTS (SELECT 1 FROM public.users_reviews_events e WHERE e.user_id = d AND e.event = 'CONFIRMED' AND e.actor_id = adm));
    UPDATE public.users_reviews SET confirmed_at = v_now - interval '30 days' WHERE user_id = d;
    PERFORM pg_temp.check('30 dias ainda vale', (SELECT x.is_confirmed FROM public.fn_users_review_board() x WHERE x.user_id = d));
    UPDATE public.users_reviews SET confirmed_at = v_now - interval '30 days 1 minute' WHERE user_id = d;
    PERFORM pg_temp.check('mais de 30 dias venceu', (SELECT NOT x.is_confirmed FROM public.fn_users_review_board() x WHERE x.user_id = d));

    -- 6) Inativar e ativar
    PERFORM pg_temp.expect('inativar a si mesmo', adm, format('SELECT public.fn_users_review_inactivate(%s)', adm), '42501');
    PERFORM pg_temp.expect('comum inativa', b, format('SELECT public.fn_users_review_inactivate(%s)', d), '42501');
    PERFORM pg_temp.login(NULL);
    DELETE FROM public.users_reviews_events WHERE user_id IN (c, d);
    PERFORM pg_temp.expect('inativar', adm, format('SELECT public.fn_users_review_inactivate(%s)', d), 'OK');
    PERFORM pg_temp.check('inativo', (SELECT status_id = 3 FROM public.users WHERE id = d));
    PERFORM pg_temp.login(adm);
    SELECT public.fn_users_review_activate(d) INTO v_txt;
    PERFORM pg_temp.check('ativar completo', v_txt = '{}' AND (SELECT status_id = 2 FROM public.users WHERE id = d));
    PERFORM pg_temp.check('ativado já confirmado', (SELECT x.is_confirmed FROM public.fn_users_review_board() x WHERE x.user_id = d));
    PERFORM pg_temp.check('eventos da situação', (SELECT array_agg(e.event || ':' || COALESCE(e.from_value, '') || '>' || COALESCE(e.to_value, '') ORDER BY e.id)
          FROM public.users_reviews_events e WHERE e.user_id = d) = ARRAY['STATUS:2>3', 'STATUS:3>2', 'CONFIRMED:>']);
    PERFORM pg_temp.login(NULL);
    UPDATE public.users SET status_id = 3 WHERE id = c;
    PERFORM pg_temp.login(adm);
    SELECT public.fn_users_review_activate(c) INTO v_txt;
    PERFORM pg_temp.check('ativar incompleto não muda nada', v_txt = ARRAY['MOBILE'] AND (SELECT status_id = 3 FROM public.users WHERE id = c));
    PERFORM pg_temp.login(NULL);

    -- 6b) Não possui celular
    UPDATE public.users SET status_id = 2, is_team_leader = false WHERE id IN (b, c);
    UPDATE public.users SET phone = '(51) 91111-2222' WHERE id = c;
    PERFORM pg_temp.login(adm);
    PERFORM pg_temp.check('antes: falta o celular', public.fn_users_review_missing(c) = ARRAY['MOBILE']);
    v_new := public.fn_users_review_save(c, t1, NULL, false, 'SEG_SEX', NULL, '08:00', '18:00', true, public.fn_users_review_version(c));
    SELECT * INTO u FROM public.users WHERE id = c;
    PERFORM pg_temp.check('número não verificado sai do cadastro', u.phone IS NULL AND u.mobile IS NULL AND u.mobile_full IS NULL AND u.mobile_mask IS NULL AND u.mobile_whatsapp IS NULL);
    PERFORM pg_temp.check('dispensado e no quadro', (SELECT x.has_no_mobile AND x.missing = '{}' AND x.version = v_new FROM public.fn_users_review_board() x WHERE x.user_id = c));
    PERFORM pg_temp.check('evento de quem marcou', EXISTS (SELECT 1 FROM public.users_reviews_events e
        WHERE e.user_id = c AND e.event = 'NO_MOBILE' AND e.from_value = 'false' AND e.to_value = 'true' AND e.actor_id = adm));
    PERFORM pg_temp.check('confirma sem celular', (SELECT x.is_confirmed FROM public.fn_users_review_confirm(ARRAY[c]) x));
    PERFORM pg_temp.login(NULL);
    PERFORM pg_temp.expect('verificado não perde o número', adm, format(replace(c_save, 'false, public', 'true, public'), d, t1, 'NULL', 'false', 'SEG_SEX', NULL, '08:00', '18:00'), '22023');
    PERFORM pg_temp.expect('líder precisa de celular', adm, format(replace(c_save, 'false, public', 'true, public'), a, t1, 'NULL', 'true', 'SEG_SEX', NULL, '08:00', '18:00'), '22023');
    UPDATE public.users SET is_team_leader = true WHERE id = c;
    PERFORM pg_temp.check('virou líder: volta a faltar', 'MOBILE' = ANY (public.fn_users_review_missing(c)));
    UPDATE public.users SET is_team_leader = false, mobile = '51911112222' WHERE id = c;
    PERFORM pg_temp.check('ganhou número: volta a pedir a verificação', public.fn_users_review_missing(c) = ARRAY['MOBILE'] AND NOT public.fn_users_review_no_mobile(c));
    UPDATE public.users SET mobile = '' WHERE id = c;
    PERFORM pg_temp.expect('desmarcar', adm, format(c_save, c, t1, 'NULL', 'false', 'SEG_SEX', NULL, '08:00', '18:00'), 'OK');
    PERFORM pg_temp.check('desmarcado', public.fn_users_review_missing(c) = ARRAY['MOBILE']);

    -- 7) Situação trocada pelas telas atuais também fica registrada
    DELETE FROM public.users_reviews_events WHERE user_id = d;
    PERFORM pg_temp.login(adm);
    UPDATE public.users SET status_id = 3 WHERE id = d;
    UPDATE public.users SET status_id = 3, name_short = name_short WHERE id = d;
    PERFORM pg_temp.check('um evento só, com quem fez', (SELECT count(*) = 1 AND min(e.actor_id) = adm FROM public.users_reviews_events e WHERE e.user_id = d));
    PERFORM pg_temp.login(NULL);

    -- 8) Privilégios
    FOR r IN SELECT p.oid::regprocedure::text AS f FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
              WHERE n.nspname = 'public' AND p.proname LIKE 'fn\_users\_review%' LOOP
        PERFORM pg_temp.check('anon executa ' || r.f, NOT has_function_privilege('anon', r.f, 'EXECUTE'));
        PERFORM pg_temp.check('privilégio de ' || r.f, has_function_privilege('authenticated', r.f, 'EXECUTE')
            = (r.f ~ 'fn_users_review_(board|teams|move|save|confirm|activate|inactivate)\('));
    END LOOP;
    PERFORM pg_temp.check('tabelas fechadas', NOT has_table_privilege('authenticated', 'public.users_reviews', 'SELECT')
        AND NOT has_table_privilege('authenticated', 'public.users_reviews_events', 'SELECT'));
END $$;
ROLLBACK;
