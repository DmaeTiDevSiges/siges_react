-- Teste da 20261306. NÃO grava nada: tudo é desfeito. Sucesso = nenhum erro.
-- Rode o arquivo INTEIRO de uma vez: um trecho sem o BEGIN gravaria dados reais.
-- Precisa de um usuário ativo com login e equipe que enxergue uma OS.
-- O último resultado mostra o tempo de cada função (o limite da API costuma ser 8 s).
BEGIN;

CREATE TEMP TABLE central_teste (funcao text, resultado jsonb, tempo interval) ON COMMIT DROP;

DO $$
DECLARE
    v_user record; v_order bigint; v_before jsonb; v_after jsonb; v_start timestamptz; v_state text;
BEGIN
    FOR v_user IN
        SELECT u.id, u.uuid FROM public.users u JOIN auth.users l ON l.id = u.uuid
         WHERE u.status_id = 2 AND u.team_id IS NOT NULL ORDER BY u.id LIMIT 50
    LOOP
        PERFORM set_config('request.jwt.claim.sub', v_user.uuid::text, true);
        PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user.uuid, 'role', 'authenticated')::text, true);
        SELECT min(o.id) INTO v_order FROM public.v_orders o WHERE o.status_id IN (3, 4, 5) AND o.parent_id IS NOT NULL;
        EXIT WHEN v_order IS NOT NULL;
    END LOOP;
    IF v_order IS NULL THEN RAISE EXCEPTION 'TESTE incompleto: nenhum usuário enxerga uma OS em aberto.'; END IF;
    PERFORM set_config('request.jwt.claim.sub', '', true);
    PERFORM set_config('request.jwt.claims', '', true);
    UPDATE public.users SET is_admin_super = true WHERE id = v_user.id;
    PERFORM set_config('request.jwt.claim.sub', v_user.uuid::text, true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user.uuid, 'role', 'authenticated')::text, true);

    v_start := clock_timestamp();
    v_before := public.fn_central_orders_month();
    INSERT INTO central_teste VALUES ('OS do mês', v_before, clock_timestamp() - v_start);
    v_start := clock_timestamp();
    v_after := public.fn_central_availability_month();
    INSERT INTO central_teste VALUES ('Disponibilidade', v_after, clock_timestamp() - v_start);
    IF (v_after->>'current')::numeric NOT BETWEEN 0 AND 100 THEN RAISE EXCEPTION 'TESTE falhou: disponibilidade fora de 0 a 100'; END IF;

    -- Concluir uma OS hoje: sai das abertas, entra nas concluídas do mês e da semana.
    UPDATE public.orders SET status_id = 8, status_at = timezone('America/Sao_Paulo', now()) WHERE id = v_order;
    v_after := public.fn_central_orders_month();
    IF (v_after->>'open')::int <> (v_before->>'open')::int - 1
       OR (v_after->>'done')::int <> (v_before->>'done')::int + 1
       OR (v_after#>>'{weeks,5,done}')::int <> (v_before#>>'{weeks,5,done}')::int + 1
       OR jsonb_array_length(v_after->'weeks') <> 6 THEN
        RAISE EXCEPTION 'TESTE falhou: conclusão de OS. Antes: %. Depois: %', v_before, v_after;
    END IF;

    PERFORM set_config('request.jwt.claim.sub', '', true);
    PERFORM set_config('request.jwt.claims', '', true);
    BEGIN PERFORM public.fn_central_orders_month(); EXCEPTION WHEN OTHERS THEN v_state := SQLSTATE; END;
    IF v_state IS DISTINCT FROM '42501' THEN RAISE EXCEPTION 'TESTE falhou: OS do mês exige permissão'; END IF;
    v_state := NULL;
    BEGIN PERFORM public.fn_central_availability_month(); EXCEPTION WHEN OTHERS THEN v_state := SQLSTATE; END;
    IF v_state IS DISTINCT FROM '42501' THEN RAISE EXCEPTION 'TESTE falhou: disponibilidade exige permissão'; END IF;
END $$;

SELECT * FROM central_teste;

ROLLBACK;
