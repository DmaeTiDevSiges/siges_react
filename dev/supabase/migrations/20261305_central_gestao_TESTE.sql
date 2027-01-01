-- Teste da 20261305. NÃO grava nada: tudo é desfeito. Sucesso = nenhum erro.
-- Rode o arquivo INTEIRO de uma vez: um trecho sem o BEGIN gravaria dados reais.
-- Precisa de um usuário ativo com login e equipe que enxergue uma OS Autorizada, e de
-- uma posição de ativo em unidade em operação. O usuário vira super só durante o teste.
BEGIN;

CREATE FUNCTION pg_temp.check(p_case text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'TESTE falhou: %', p_case; END IF;
END $$;

DO $$
DECLARE
    v_now timestamp := timezone('America/Sao_Paulo', now());
    v_user record; v_order bigint; v_node record; v_res jsonb; v_item jsonb; v_state text;
BEGIN
    PERFORM pg_temp.check('rota criada', EXISTS (SELECT 1 FROM public.cfg_routes WHERE route_key = 'dashboard_central'));

    -- Primeiro usuário que enxerga uma OS Autorizada.
    FOR v_user IN
        SELECT u.id, u.uuid FROM public.users u JOIN auth.users l ON l.id = u.uuid
         WHERE u.status_id = 2 AND u.team_id IS NOT NULL ORDER BY u.id LIMIT 50
    LOOP
        PERFORM set_config('request.jwt.claim.sub', v_user.uuid::text, true);
        PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user.uuid, 'role', 'authenticated')::text, true);
        SELECT min(o.id) INTO v_order FROM public.v_orders o WHERE o.status_id = 3 AND o.parent_id IS NOT NULL;
        EXIT WHEN v_order IS NOT NULL;
    END LOOP;
    IF v_order IS NULL THEN RAISE EXCEPTION 'TESTE incompleto: nenhum usuário enxerga uma OS Autorizada.'; END IF;
    -- O gatilho de proteção só deixa mudar o campo sem usuário logado.
    PERFORM set_config('request.jwt.claim.sub', '', true);
    PERFORM set_config('request.jwt.claims', '', true);
    UPDATE public.users SET is_admin_super = true WHERE id = v_user.id;
    PERFORM set_config('request.jwt.claim.sub', v_user.uuid::text, true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user.uuid, 'role', 'authenticated')::text, true);

    -- OS: 31 dias entra, 30 não; vale a autorização mais recente; sem data não conta.
    DELETE FROM public.orders_statuses_logs WHERE order_id = v_order;
    INSERT INTO public.orders_statuses_logs (order_id, order_status_id, order_status_at, created_date)
    VALUES (v_order, 3, v_now - interval '31 days', v_now);
    v_res := public.fn_central_orders_overdue(30, 100000);
    SELECT i INTO v_item FROM jsonb_array_elements(v_res->'items') i WHERE (i->>'id')::bigint = v_order;
    PERFORM pg_temp.check('31 dias é atrasada', (v_item->>'days')::int = 31);
    PERFORM pg_temp.check('total confere com a lista', (v_res->>'total')::int = jsonb_array_length(v_res->'items'));
    PERFORM pg_temp.check('limite corta só a lista',
        (public.fn_central_orders_overdue(30, 0)->>'total')::int = (v_res->>'total')::int);

    INSERT INTO public.orders_statuses_logs (order_id, order_status_id, order_status_at, created_date)
    VALUES (v_order, 3, v_now - interval '30 days', v_now);
    v_res := public.fn_central_orders_overdue(30, 100000);
    PERFORM pg_temp.check('reautorizada há 30 dias não é atrasada', NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_res->'items') i WHERE (i->>'id')::bigint = v_order));

    DELETE FROM public.orders_statuses_logs WHERE order_id = v_order;
    UPDATE public.orders SET status_at = NULL WHERE id = v_order;
    PERFORM pg_temp.check('sem data é contada à parte',
        (public.fn_central_orders_overdue(30)->>'without_date')::int = (v_res->>'without_date')::int + 1);

    -- Ativo: parado há 12 dias, com leitura repetida hoje.
    SELECT n.id, n.unit_id, n.asset_tag_id, n.asset_tag_sub_id INTO v_node
      FROM public.cfg_units_assets_tags n JOIN public.units u ON u.id = n.unit_id
     WHERE n.is_deleted IS NOT TRUE AND n.is_active IS NOT FALSE AND u.status_id = 3 AND u.is_deleted IS NOT TRUE
     ORDER BY n.id LIMIT 1;
    IF v_node.id IS NULL THEN RAISE EXCEPTION 'TESTE incompleto: nenhuma posição de ativo em unidade em operação.'; END IF;
    DELETE FROM public.assets_available WHERE unit_asset_tag_id = v_node.id
        OR (unit_asset_tag_id IS NULL AND unit_id = v_node.unit_id AND asset_tag_id = v_node.asset_tag_id
            AND asset_tag_sub_id IS NOT DISTINCT FROM v_node.asset_tag_sub_id);
    INSERT INTO public.assets_available (created_at, reported_at, unit_id, asset_tag_id, asset_tag_sub_id, unit_asset_tag_id, is_available)
    SELECT v_now, t.at, v_node.unit_id, v_node.asset_tag_id, v_node.asset_tag_sub_id, v_node.id, t.ok
      FROM (VALUES (v_now - interval '40 days', false), (v_now - interval '20 days', true),
                   (v_now - interval '12 days', false), (v_now - interval '1 minute', false)) t(at, ok);
    UPDATE public.cfg_units_assets_tags SET last_is_available = false, last_reported_at = v_now WHERE id = v_node.id;
    v_res := public.fn_central_assets_unavailable(100000);
    SELECT i INTO v_item FROM jsonb_array_elements(v_res->'items') i WHERE (i->>'id')::bigint = v_node.id;
    PERFORM pg_temp.check('parada começa há 12 dias', (v_item->>'days')::int = 12);
    PERFORM pg_temp.check('total de ativos confere', (v_res->>'total')::int = jsonb_array_length(v_res->'items'));

    -- Sem permissão.
    PERFORM set_config('request.jwt.claim.sub', '', true);
    PERFORM set_config('request.jwt.claims', '', true);
    UPDATE public.users SET is_admin_super = false, profile_id = NULL WHERE id = v_user.id;
    PERFORM set_config('request.jwt.claim.sub', v_user.uuid::text, true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user.uuid, 'role', 'authenticated')::text, true);
    BEGIN PERFORM public.fn_central_orders_overdue(30); EXCEPTION WHEN OTHERS THEN v_state := SQLSTATE; END;
    PERFORM pg_temp.check('OS exige permissão', v_state = '42501');
    v_state := NULL;
    BEGIN PERFORM public.fn_central_assets_unavailable(); EXCEPTION WHEN OTHERS THEN v_state := SQLSTATE; END;
    PERFORM pg_temp.check('ativos exigem permissão', v_state = '42501');
END $$;

ROLLBACK;
