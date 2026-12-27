-- Teste da 20261291. NÃO grava nem envia nada: tudo é desfeito. Sucesso = nenhum erro.
-- Rode o arquivo INTEIRO de uma vez: um trecho sem o BEGIN alteraria dados reais.
-- Precisa de uma empresa com pelo menos 4 usuários comuns com login e outra com 1.
BEGIN;

CREATE FUNCTION pg_temp.login(p_id bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_uuid text; v_email text;
BEGIN
    SELECT uuid::text, email INTO v_uuid, v_email FROM public.users WHERE id = p_id;
    PERFORM set_config('request.jwt.claim.sub', COALESCE(v_uuid, ''), true);
    PERFORM set_config('request.jwt.claims',
        CASE WHEN v_uuid IS NULL THEN '' ELSE jsonb_build_object('sub', v_uuid, 'email', v_email, 'role', 'authenticated')::text END, true);
END $$;

-- Pedido feito pelo usuário p_as. Devolve o código do erro ou 'OK'.
CREATE FUNCTION pg_temp.try_request(p_as bigint, p_user bigint, p_mobile text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_temp.login(p_as);
    PERFORM public.fn_mobile_verification_request(p_user, p_mobile);
    PERFORM pg_temp.login(NULL);
    RETURN 'OK';
EXCEPTION WHEN OTHERS THEN
    RETURN SQLSTATE;
END $$;

DO $$
DECLARE
    v_company bigint; v_ids bigint[]; a bigint; b bigint; col bigint; adm bigint; ext bigint; sup bigint;
    v_req uuid; v_req2 uuid; v_code text; v_code2 text; v_txt text; v_n int; r record; s record; v_old text; i int;
    v_now timestamp := timezone('America/Sao_Paulo', now());
    c_mob constant text := '(51) 99999-8888';
    c_dig constant text := '51999998888';
    c_jid constant text := '555199998888@s.whatsapp.net';
BEGIN
    PERFORM pg_temp.login(NULL);

    SELECT x.company_id, x.ids INTO v_company, v_ids
      FROM (SELECT t.company_id, (array_agg(u.id ORDER BY u.id))[1:4] AS ids, count(*) AS n
              FROM public.users u JOIN public.cfg_teams t ON t.id = u.team_id
             WHERE u.status_id = 2 AND u.uuid IS NOT NULL
               AND NOT COALESCE(u.is_admin, false) AND NOT COALESCE(u.is_admin_super, false)
             GROUP BY t.company_id) x
     WHERE x.n >= 4 ORDER BY x.n DESC LIMIT 1;
    SELECT u.id INTO ext FROM public.users u JOIN public.cfg_teams t ON t.id = u.team_id
     WHERE t.company_id <> v_company AND u.uuid IS NOT NULL AND NOT COALESCE(u.is_admin_super, false) LIMIT 1;
    SELECT u.id INTO sup FROM public.users u WHERE u.is_admin_super AND u.uuid IS NOT NULL LIMIT 1;
    IF v_ids IS NULL OR ext IS NULL OR sup IS NULL THEN
        RAISE EXCEPTION 'TESTE incompleto: faltam usuários para montar o cenário.';
    END IF;
    a := v_ids[1]; b := v_ids[2]; col := v_ids[3]; adm := v_ids[4];
    UPDATE public.users SET is_admin = true WHERE id IN (adm, ext);
    DELETE FROM public.users_mobile_verifications WHERE user_id IN (a, b);
    DELETE FROM public.users_mobile_verification_requests WHERE user_id IN (a, b) OR mobile_digits = c_dig;
    UPDATE public.users SET mobile = '51911112222', mobile_whatsapp = 'antigo@s.whatsapp.net' WHERE id IN (a, b);

    -- 1) Quem pode pedir
    FOR r IN SELECT * FROM (VALUES
        ('própria pessoa', a, c_mob, 'OK'), ('admin da empresa', adm, '5551999998888', 'OK'),
        ('super admin', sup, c_mob, 'OK'), ('colega', col, c_mob, '42501'),
        ('admin de outra empresa', ext, c_mob, '42501'),
        ('9 dígitos', a, '519999988', '22023'), ('12 dígitos', a, '519999988881', '22023'),
        ('sem DDD válido', a, '01999998888', '22023')
    ) t(caso, quem, mob, esperado) LOOP
        v_txt := pg_temp.try_request(r.quem, a, r.mob);
        IF v_txt <> r.esperado THEN RAISE EXCEPTION 'TESTE falhou (%): esperava %, veio %', r.caso, r.esperado, v_txt; END IF;
    END LOOP;
    SELECT count(*) INTO v_n FROM public.users_mobile_verification_requests WHERE user_id = a AND mobile_digits = c_dig;
    IF v_n <> 3 THEN RAISE EXCEPTION 'TESTE falhou: número não normalizado (%)', v_n; END IF;
    SELECT count(*) INTO v_n FROM public.users_mobile_verification_requests WHERE user_id = a AND status = 'PENDING';
    IF v_n <> 1 THEN RAISE EXCEPTION 'TESTE falhou: pedido novo não substituiu o anterior (% pendentes)', v_n; END IF;

    -- 2) Envio pelo n8n: uma vez só, com o texto exato
    SELECT id INTO v_req FROM public.users_mobile_verification_requests WHERE user_id = a AND status = 'PENDING';
    SELECT * INTO r FROM public.fn_mobile_verification_claim(v_req);
    v_code := substring(r.msg FROM 'é ([0-9]{6})\.');
    SELECT COALESCE(NULLIF(name_short, ''), name_full) INTO v_txt FROM public.users WHERE id = a;
    IF r.number IS DISTINCT FROM '5551999998888' OR r.request_id IS DISTINCT FROM v_req OR r.msg IS DISTINCT FROM
       'SIGES: o código de verificação de ' || v_txt || ' é ' || v_code || '. Vale por 10 minutos. Informe-o somente no SIGES ou ao administrador da sua empresa.' THEN
        RAISE EXCEPTION 'TESTE falhou: mensagem: % / %', r.number, r.msg;
    END IF;
    IF EXISTS (SELECT 1 FROM public.fn_mobile_verification_claim(v_req)) THEN RAISE EXCEPTION 'TESTE falhou: enviaria duas vezes'; END IF;
    IF (SELECT q.code_hash FROM public.users_mobile_verification_requests q WHERE q.id = v_req) IS NULL
       OR EXISTS (SELECT 1 FROM public.users_mobile_verification_requests q
                   WHERE q.id = v_req AND (to_jsonb(q) - 'id' - 'code_hash')::text LIKE '%' || v_code || '%') THEN
        RAISE EXCEPTION 'TESTE falhou: código guardado em texto ou sem hash';
    END IF;
    IF pg_temp.try_request(a, a, c_mob) <> 'P0001' THEN RAISE EXCEPTION 'TESTE falhou: reenvio em menos de 1 minuto'; END IF;
    PERFORM public.fn_mobile_verification_finish(v_req, 'SENT', c_jid);

    -- 3) Pendente visível só para quem pode; número antigo ainda vale
    PERFORM pg_temp.login(a);
    SELECT * INTO s FROM public.fn_mobile_verification_status(a);
    IF s.is_verified OR s.pending_request_id IS DISTINCT FROM v_req OR s.pending_mobile IS DISTINCT FROM c_dig THEN
        RAISE EXCEPTION 'TESTE falhou: situação pendente: %', s;
    END IF;
    IF (SELECT mobile FROM public.users WHERE id = a) <> '51911112222' THEN RAISE EXCEPTION 'TESTE falhou: trocou o número antes da hora'; END IF;
    PERFORM pg_temp.login(col);
    BEGIN
        PERFORM public.fn_mobile_verification_confirm(v_req, v_code);
        RAISE EXCEPTION 'TESTE falhou: colega confirmou';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN
        PERFORM * FROM public.fn_mobile_verification_status(a);
        RAISE EXCEPTION 'TESTE falhou: colega viu a situação';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;

    -- 4) Confirmação pela própria pessoa
    PERFORM pg_temp.login(a);
    IF public.fn_mobile_verification_confirm(v_req, v_code) <> 'OK' THEN RAISE EXCEPTION 'TESTE falhou: código certo recusado'; END IF;
    IF public.fn_mobile_verification_confirm(v_req, v_code) <> 'EXPIRED' THEN RAISE EXCEPTION 'TESTE falhou: código reutilizado'; END IF;
    SELECT * INTO s FROM public.fn_mobile_verification_status(a);
    IF NOT s.is_verified OR NOT s.is_self OR s.pending_request_id IS NOT NULL THEN RAISE EXCEPTION 'TESTE falhou: não ficou verificado: %', s; END IF;
    SELECT * INTO r FROM public.users WHERE id = a;
    IF r.mobile <> c_dig OR r.mobile_full <> '5551999998888' OR r.mobile_mask <> c_mob OR r.mobile_whatsapp <> c_jid THEN
        RAISE EXCEPTION 'TESTE falhou: cadastro: % % % %', r.mobile, r.mobile_full, r.mobile_mask, r.mobile_whatsapp;
    END IF;

    -- 5) Salvar o perfil não troca o endereço verificado; número novo perde a verificação
    UPDATE public.users SET mobile = c_mob, mobile_whatsapp = 'calculado@s.whatsapp.net' WHERE id = a;
    IF (SELECT mobile_whatsapp FROM public.users WHERE id = a) <> c_jid THEN RAISE EXCEPTION 'TESTE falhou: endereço verificado sobrescrito'; END IF;
    UPDATE public.users SET mobile = '51922223333', mobile_whatsapp = 'novo@s.whatsapp.net' WHERE id = a;
    SELECT * INTO s FROM public.fn_mobile_verification_status(a);
    IF s.is_verified OR (SELECT mobile_whatsapp FROM public.users WHERE id = a) <> 'novo@s.whatsapp.net' THEN
        RAISE EXCEPTION 'TESTE falhou: número novo continuou verificado';
    END IF;
    UPDATE public.users SET mobile = c_dig, mobile_whatsapp = 'estimado@s.whatsapp.net' WHERE id = a;
    SELECT * INTO s FROM public.fn_mobile_verification_status(a);
    IF s.is_verified OR (SELECT mobile_whatsapp FROM public.users WHERE id = a) <> 'estimado@s.whatsapp.net' THEN
        RAISE EXCEPTION 'TESTE falhou: voltar ao número antigo recuperou a verificação sem código novo';
    END IF;

    -- 6) Celular compartilhado: o código de uma pessoa não serve para a outra
    PERFORM pg_temp.login(adm);
    v_req2 := public.fn_mobile_verification_request(b, c_mob);
    SELECT substring(msg FROM 'é ([0-9]{6})\.') INTO v_code2 FROM public.fn_mobile_verification_claim(v_req2);
    PERFORM public.fn_mobile_verification_finish(v_req2, 'SENT', c_jid);
    IF v_code <> v_code2 AND public.fn_mobile_verification_confirm(v_req2, v_code) <> 'WRONG' THEN
        RAISE EXCEPTION 'TESTE falhou: código de A aceito para B';
    END IF;
    IF public.fn_mobile_verification_confirm(v_req2, v_code2) <> 'OK' THEN RAISE EXCEPTION 'TESTE falhou: B não verificou'; END IF;
    SELECT * INTO s FROM public.fn_mobile_verification_status(b);
    IF s.is_self THEN RAISE EXCEPTION 'TESTE falhou: admin digitou, mas consta a própria pessoa'; END IF;
    SELECT COALESCE(NULLIF(name_short, ''), name_full) INTO v_txt FROM public.users WHERE id = b;
    SELECT * INTO s FROM public.fn_mobile_verification_status(a);
    IF NOT (v_txt = ANY (s.shared_with)) THEN RAISE EXCEPTION 'TESTE falhou: compartilhado não aparece: %', s.shared_with; END IF;
    PERFORM pg_temp.login(a);
    SELECT * INTO s FROM public.fn_mobile_verification_status(a);
    IF cardinality(s.shared_with) <> 0 THEN RAISE EXCEPTION 'TESTE falhou: não admin viu com quem compartilha'; END IF;

    -- 7) Erros, tentativas e validade
    DELETE FROM public.users_mobile_verification_requests WHERE user_id IN (a, b);
    v_req := public.fn_mobile_verification_request(a, c_mob);
    SELECT substring(msg FROM 'é ([0-9]{6})\.') INTO v_code FROM public.fn_mobile_verification_claim(v_req);
    PERFORM public.fn_mobile_verification_finish(v_req, 'SENT', c_jid);
    v_old := CASE WHEN v_code = '000000' THEN '111111' ELSE '000000' END;
    FOR i IN 1..5 LOOP
        v_txt := public.fn_mobile_verification_confirm(v_req, v_old);
        IF v_txt <> (CASE WHEN i < 5 THEN 'WRONG' ELSE 'LOCKED' END) THEN RAISE EXCEPTION 'TESTE falhou: tentativa % deu %', i, v_txt; END IF;
    END LOOP;
    IF public.fn_mobile_verification_confirm(v_req, v_code) <> 'LOCKED' THEN RAISE EXCEPTION 'TESTE falhou: aceitou após 5 erros'; END IF;
    UPDATE public.users_mobile_verification_requests SET attempts = 0, expires_at = v_now - interval '1 second' WHERE id = v_req;
    IF public.fn_mobile_verification_confirm(v_req, v_code) <> 'EXPIRED' THEN RAISE EXCEPTION 'TESTE falhou: aceitou vencido'; END IF;

    -- 8) Pedido velho não envia; sem WhatsApp e falha liberam novo pedido na hora
    DELETE FROM public.users_mobile_verification_requests WHERE user_id = a;
    v_req := public.fn_mobile_verification_request(a, c_mob);
    UPDATE public.users_mobile_verification_requests SET created_at = v_now - interval '3 minutes' WHERE id = v_req;
    IF EXISTS (SELECT 1 FROM public.fn_mobile_verification_claim(v_req)) THEN RAISE EXCEPTION 'TESTE falhou: enviou pedido velho'; END IF;
    FOREACH v_txt IN ARRAY ARRAY['NO_WHATSAPP', 'FAILED'] LOOP
        v_req := public.fn_mobile_verification_request(a, c_mob);
        PERFORM * FROM public.fn_mobile_verification_claim(v_req);
        IF (SELECT f.status FROM public.fn_mobile_verification_finish(v_req, v_txt, NULL) f) <> v_txt THEN RAISE EXCEPTION 'TESTE falhou: resultado %', v_txt; END IF;
        IF public.fn_mobile_verification_confirm(v_req, '123456') <> 'EXPIRED' THEN RAISE EXCEPTION 'TESTE falhou: confirmou sem envio'; END IF;
    END LOOP;
    -- Pedido que o n8n nunca pegou não trava o próximo
    PERFORM public.fn_mobile_verification_request(a, c_mob);
    PERFORM public.fn_mobile_verification_request(a, c_mob);

    -- 9) Limites do dia: 5 por pessoa e 20 por número; falhas não contam
    DELETE FROM public.users_mobile_verification_requests WHERE user_id = a OR mobile_digits = c_dig;
    INSERT INTO public.users_mobile_verification_requests (user_id, requested_by, mobile_digits, status, created_at, claimed_at)
    SELECT a, a, '51900000000', CASE WHEN g <= 4 THEN 'SENT' ELSE 'FAILED' END, v_now - interval '5 minutes', v_now - interval '5 minutes'
      FROM generate_series(1, 9) g;
    IF pg_temp.try_request(a, a, c_mob) <> 'OK' THEN RAISE EXCEPTION 'TESTE falhou: falhas contaram no limite'; END IF;
    UPDATE public.users_mobile_verification_requests SET status = 'SENT' WHERE user_id = a AND status = 'FAILED';
    IF pg_temp.try_request(a, a, c_mob) <> 'P0001' THEN RAISE EXCEPTION 'TESTE falhou: passou de 5 por pessoa'; END IF;
    UPDATE public.users_mobile_verification_requests SET user_id = col, mobile_digits = c_dig WHERE user_id = a;
    INSERT INTO public.users_mobile_verification_requests (user_id, requested_by, mobile_digits, status, created_at, claimed_at)
    SELECT col, col, c_dig, 'SENT', v_now - interval '5 minutes', v_now - interval '5 minutes' FROM generate_series(1, 20);
    IF pg_temp.try_request(a, a, c_mob) <> 'P0001' THEN RAISE EXCEPTION 'TESTE falhou: passou de 20 por número'; END IF;
    -- Pedido feito antes de o limite encher também não é enviado
    INSERT INTO public.users_mobile_verification_requests (user_id, requested_by, mobile_digits)
    VALUES (a, a, c_dig) RETURNING id INTO v_req;
    IF EXISTS (SELECT 1 FROM public.fn_mobile_verification_claim(v_req)) THEN RAISE EXCEPTION 'TESTE falhou: envio passou de 20 por número'; END IF;
    IF (SELECT q.status FROM public.users_mobile_verification_requests q WHERE q.id = v_req) <> 'FAILED' THEN
        RAISE EXCEPTION 'TESTE falhou: pedido barrado no envio não ficou como falha';
    END IF;

    -- 10) O app não lê as tabelas nem executa as funções do n8n
    IF has_table_privilege('authenticated', 'public.users_mobile_verifications', 'SELECT')
       OR has_table_privilege('authenticated', 'public.users_mobile_verification_requests', 'SELECT')
       OR has_function_privilege('authenticated', 'public.fn_mobile_verification_claim(uuid)', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.fn_mobile_verification_finish(uuid, text, text)', 'EXECUTE')
       OR has_function_privilege('anon', 'public.fn_mobile_verification_request(bigint, text)', 'EXECUTE')
       OR NOT has_function_privilege('authenticated', 'public.fn_mobile_verification_request(bigint, text)', 'EXECUTE') THEN
        RAISE EXCEPTION 'TESTE falhou: privilégios';
    END IF;
END $$;
ROLLBACK;
