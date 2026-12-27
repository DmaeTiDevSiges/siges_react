-- Teste da 20261294. NÃO grava nada: tudo é desfeito. Sucesso = nenhum erro.
-- Rode o arquivo INTEIRO de uma vez: um trecho sem o BEGIN alteraria dados reais.
-- Precisa de 4 usuários comuns com login.
BEGIN;

CREATE FUNCTION pg_temp.check(p_case text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'TESTE falhou: %', p_case; END IF;
END $$;

-- Data do bloqueio no login do usuário.
CREATE FUNCTION pg_temp.ban(p_id bigint) RETURNS timestamptz LANGUAGE sql AS $$
    SELECT a.banned_until FROM auth.users a JOIN public.users u ON u.uuid = a.id WHERE u.id = p_id
$$;

CREATE FUNCTION pg_temp.act(p_id bigint, p_simulate boolean) RETURNS text LANGUAGE sql AS $$
    SELECT x.action FROM public.fn_users_access_apply(p_simulate) x WHERE x.user_id = p_id
$$;

DO $$
DECLARE
    c_block constant timestamptz := '2999-12-31 00:00:00+00';
    v_ids bigint[]; a bigint; b bigint; c bigint; d bigint;
    v_state text; v_msg text; v_login_d uuid; v_login_a uuid; v_txt text;
BEGIN
    PERFORM set_config('request.jwt.claim.sub', '', true);
    PERFORM set_config('request.jwt.claims', '', true);

    SELECT array_agg(x.id) INTO v_ids FROM (
        SELECT min(u.id) AS id FROM public.users u JOIN auth.users l ON l.id = u.uuid
         WHERE NOT COALESCE(u.is_admin, false) AND NOT COALESCE(u.is_admin_super, false)
         GROUP BY u.uuid HAVING count(*) = 1 ORDER BY 1 LIMIT 4) x;
    IF COALESCE(cardinality(v_ids), 0) < 4 THEN
        RAISE EXCEPTION 'TESTE incompleto: faltam 4 usuários comuns com login.';
    END IF;
    a := v_ids[1]; b := v_ids[2]; c := v_ids[3]; d := v_ids[4];

    UPDATE public.users SET is_ov_in_progress = false, ov_id_in_progress = NULL WHERE id = ANY (v_ids);
    UPDATE public.users SET status_id = 2 WHERE id = ANY (v_ids);
    UPDATE auth.users SET banned_until = NULL WHERE id IN (SELECT uuid FROM public.users WHERE id = ANY (v_ids));

    -- 1) Inativar bloqueia; ativar ou pôr em análise libera
    UPDATE public.users SET status_id = 3 WHERE id = a;
    PERFORM pg_temp.check('inativar bloqueia', pg_temp.ban(a) = c_block);
    PERFORM pg_temp.check('só o login da pessoa', pg_temp.ban(b) IS NULL);
    UPDATE public.users SET status_id = 2 WHERE id = a;
    PERFORM pg_temp.check('reativar libera', pg_temp.ban(a) IS NULL);
    UPDATE public.users SET status_id = 3 WHERE id = a;
    UPDATE public.users SET status_id = 1 WHERE id = a;
    PERFORM pg_temp.check('em análise libera', pg_temp.ban(a) IS NULL);

    -- 2) Em visita não é inativado (pelas duas marcas)
    FOREACH v_txt IN ARRAY ARRAY['is_ov_in_progress = true, ov_id_in_progress = NULL', 'is_ov_in_progress = false, ov_id_in_progress = 1'] LOOP
        v_state := 'OK'; v_msg := '';
        BEGIN
            EXECUTE format('UPDATE public.users SET %s WHERE id = %s', v_txt, b);
            UPDATE public.users SET status_id = 3 WHERE id = b;
        EXCEPTION WHEN OTHERS THEN v_state := SQLSTATE; v_msg := SQLERRM;
        END;
        PERFORM pg_temp.check('em visita recusa: ' || v_txt || ' → ' || v_state || ' ' || v_msg,
            v_state = '23514' AND v_msg = 'A pessoa está com uma visita em andamento e não pode ser inativada.');
        PERFORM pg_temp.check('em visita não muda', pg_temp.ban(b) IS NULL AND (SELECT status_id FROM public.users WHERE id = b) = 2);
    END LOOP;

    -- 3) Bloqueio feito por outro motivo não é mexido
    UPDATE auth.users SET banned_until = '2998-01-01 00:00:00+00' WHERE id = (SELECT uuid FROM public.users WHERE id = b);
    UPDATE public.users SET status_id = 3 WHERE id = b;
    PERFORM pg_temp.check('mantém bloqueio maior existente ao inativar', pg_temp.ban(b) = '2998-01-01 00:00:00+00');
    PERFORM pg_temp.check('bloqueio alheio aparece como já bloqueado', pg_temp.act(b, true) = 'JÁ BLOQUEADO');
    UPDATE public.users SET status_id = 2 WHERE id = b;
    PERFORM pg_temp.check('reativar preserva bloqueio alheio', pg_temp.ban(b) = '2998-01-01 00:00:00+00');
    -- Bloqueio alheio já vencido não vale: inativar bloqueia
    UPDATE auth.users SET banned_until = '2020-01-01 00:00:00+00' WHERE id = (SELECT uuid FROM public.users WHERE id = b);
    UPDATE public.users SET status_id = 3 WHERE id = b;
    PERFORM pg_temp.check('bloqueio vencido é substituído', pg_temp.ban(b) = c_block);

    -- 4) uuid do inativo trocado: o novo login fica bloqueado; sem login, grava sem erro
    SELECT uuid INTO v_login_d FROM public.users WHERE id = d;
    UPDATE public.users SET uuid = gen_random_uuid() WHERE id = d;
    UPDATE public.users SET status_id = 3 WHERE id = d;
    PERFORM pg_temp.check('sem login', pg_temp.act(d, true) = 'SEM LOGIN');
    UPDATE public.users SET uuid = v_login_d WHERE id = d;
    PERFORM pg_temp.check('uuid trocado bloqueia o novo login', pg_temp.ban(d) = c_block);

    -- 5) Um segundo cadastro com o mesmo login não serve para escapar do bloqueio
    SELECT uuid INTO v_login_a FROM public.users WHERE id = a;
    UPDATE public.users SET status_id = 2 WHERE id = a;
    BEGIN
        UPDATE public.users SET uuid = v_login_a WHERE id = c;
        UPDATE public.users SET status_id = 3 WHERE id = c;
        PERFORM pg_temp.check('segundo cadastro não evita o bloqueio', pg_temp.ban(a) = c_block);
        UPDATE auth.users SET banned_until = NULL WHERE id = v_login_a;
        PERFORM pg_temp.check('segundo cadastro não evita a lista', pg_temp.act(c, true) = 'BLOQUEAR');
        RAISE EXCEPTION 'desfaz' USING ERRCODE = 'ZZ001';
    EXCEPTION WHEN SQLSTATE 'ZZ001' THEN NULL;
              WHEN unique_violation THEN NULL; -- banco não permite repetir: nada a testar
    END;

    -- 6) Inativos de antes da migration: só a função bloqueia, e só com false
    UPDATE public.users SET status_id = 3 WHERE id IN (a, c);
    UPDATE auth.users SET banned_until = NULL WHERE id IN (SELECT uuid FROM public.users WHERE id IN (a, c));
    UPDATE public.users SET is_ov_in_progress = true WHERE id = c;
    PERFORM pg_temp.check('mudar outro campo não bloqueia', pg_temp.ban(c) IS NULL);
    PERFORM pg_temp.check('simular lista', pg_temp.act(a, true) = 'BLOQUEAR' AND pg_temp.act(c, true) = 'EM VISITA');
    PERFORM pg_temp.check('simular não grava', pg_temp.ban(a) IS NULL);
    PERFORM pg_temp.check('padrão é simular', (SELECT x.action FROM public.fn_users_access_apply() x WHERE x.user_id = a) = 'BLOQUEAR'
                                              AND pg_temp.ban(a) IS NULL);
    PERFORM pg_temp.check('aplicar informa o que bloqueou', pg_temp.act(a, false) = 'BLOQUEAR');
    PERFORM pg_temp.check('aplicar bloqueia', pg_temp.ban(a) = c_block);
    PERFORM pg_temp.check('aplicar poupa quem está em visita', pg_temp.ban(c) IS NULL);
    PERFORM pg_temp.check('repetir', pg_temp.act(a, false) = 'JÁ BLOQUEADO');
    UPDATE public.users SET status_id = 2 WHERE id = a;
    PERFORM pg_temp.check('ativo não aparece', pg_temp.act(a, true) IS NULL);

    -- 7) O app não chama a função
    v_state := 'OK';
    BEGIN
        EXECUTE 'SET LOCAL ROLE authenticated';
        PERFORM * FROM public.fn_users_access_apply(true);
    EXCEPTION WHEN OTHERS THEN v_state := SQLSTATE;
    END;
    EXECUTE 'RESET ROLE';
    PERFORM pg_temp.check('app não chama a função: ' || v_state, v_state = '42501');
END $$;

ROLLBACK;
