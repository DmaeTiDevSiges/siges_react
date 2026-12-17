-- Teste da 20261255. NÃO grava nada: tudo é desfeito. Sucesso = nenhum erro.
-- Usa uma OS com contrato e quatro usuários reais, ajustados só dentro da transação.
BEGIN;

CREATE FUNCTION pg_temp.entrar(p_user bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_uuid text;
BEGIN
    SELECT uuid::text INTO v_uuid FROM public.users WHERE id = p_user;
    PERFORM set_config('request.jwt.claim.sub', v_uuid, true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uuid, 'role', 'authenticated')::text, true);
END $$;

/* Espera que o comando falhe com a mensagem (ou o código) informada. */
CREATE FUNCTION pg_temp.recusa(p_caso text, p_sql text, p_espera text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_msg text;
BEGIN
    BEGIN
        EXECUTE p_sql;
    EXCEPTION WHEN OTHERS THEN
        v_msg := SQLSTATE || ' ' || SQLERRM;
    END;
    IF v_msg IS NULL THEN RAISE EXCEPTION 'TESTE falhou: % — foi aceito', p_caso; END IF;
    IF position(p_espera IN v_msg) = 0 THEN
        RAISE EXCEPTION 'TESTE falhou: % — esperava "%", veio "%"', p_caso, p_espera, v_msg;
    END IF;
END $$;

DO $$
DECLARE
    v_order bigint; v_contract bigint; v_profile bigint; v_route bigint;
    u bigint[]; e bigint[];
    v_criador bigint; v_outro bigint; v_gestor bigint; v_cliente bigint;
    v_team bigint; v_b bigint; v_b2 bigint; v_n int; r record;
BEGIN
    SELECT o.id, o.contract_id INTO v_order, v_contract
      FROM public.orders o JOIN public.contracts c ON c.id = o.contract_id
     WHERE COALESCE(o.is_deleted, false) = false ORDER BY o.id DESC LIMIT 1;
    SELECT array_agg(id) INTO u FROM (
        SELECT min(id) AS id FROM public.users
         WHERE COALESCE(is_admin_super, false) = false AND uuid IS NOT NULL
         GROUP BY uuid HAVING count(*) = 1 ORDER BY 1 DESC LIMIT 4) t;
    SELECT array_agg(id) INTO e FROM (SELECT id FROM public.cfg_companies ORDER BY id LIMIT 4) t;
    SELECT id INTO v_profile FROM public.cfg_profiles ORDER BY id LIMIT 1;
    SELECT id INTO v_team FROM public.cfg_teams ORDER BY id LIMIT 1;
    SELECT id INTO v_route FROM public.cfg_routes WHERE route_key = 'orders_budgets';
    IF v_order IS NULL OR cardinality(u) < 4 OR cardinality(e) < 3 OR v_profile IS NULL OR v_route IS NULL OR v_team IS NULL THEN
        RAISE EXCEPTION 'TESTE incompleto: faltam OS com contrato, 4 usuários, 3 empresas, equipe, perfil ou a rota';
    END IF;
    v_criador := u[1]; v_outro := u[2]; v_gestor := u[3]; v_cliente := u[4];

    -- Cenário: criador na empresa 1, outra prestadora na 2, cliente na 3; o gestor não tem empresa.
    UPDATE public.users SET profile_id = v_profile, company_id = NULL, team_id = NULL WHERE id = ANY (u);
    UPDATE public.users SET company_id = e[2] WHERE id = v_outro;
    UPDATE public.users SET company_id = e[3] WHERE id = v_cliente;
    UPDATE public.contracts SET client_company_id = e[3] WHERE id = v_contract;
    UPDATE public.contracts_managers SET is_deleted = true WHERE contract_id = v_contract;
    INSERT INTO public.contracts_managers (contract_id, manager_id, role, is_deleted)
    VALUES (v_contract, v_gestor, 'viewer', false);
    DELETE FROM public.cfg_profiles_access WHERE profile_id = v_profile AND route_id = v_route;
    INSERT INTO public.cfg_profiles_access (profile_id, route_id, can_view, can_create, can_edit, can_delete)
    VALUES (v_profile, v_route, true, true, true, true);

    EXECUTE 'SET LOCAL ROLE authenticated';

    -- 1) Sem empresa não cria
    PERFORM pg_temp.entrar(v_criador);
    PERFORM pg_temp.recusa('1 sem empresa', format(
        'INSERT INTO public.orders_budgets (order_id, description, budget_date) VALUES (%s, ''x'', current_date)', v_order),
        'não tem empresa');
    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claim.sub', '', true);
    PERFORM set_config('request.jwt.claims', '', true);
    UPDATE public.users SET company_id = e[1] WHERE id = v_criador;
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM pg_temp.entrar(v_criador);

    -- 2) A empresa gravada é a do criador, e não pode ser informada
    INSERT INTO public.orders_budgets (order_id, description, budget_date) VALUES (v_order, 'TESTE', current_date)
    RETURNING id INTO v_b;
    SELECT * INTO r FROM public.orders_budgets WHERE id = v_b;
    IF r.company_id <> e[1] OR r.created_user_id <> v_criador OR r.status <> 'draft' THEN
        RAISE EXCEPTION 'TESTE falhou: 2 empresa, autoria ou situação';
    END IF;
    PERFORM pg_temp.recusa('2 informar empresa', format(
        'INSERT INTO public.orders_budgets (order_id, company_id, description, budget_date) VALUES (%s, %s, ''x'', current_date)',
        v_order, e[2]), '42501');

    -- 3) Situação e valor final não são graváveis pelo app
    PERFORM pg_temp.recusa('3 situação', format('UPDATE public.orders_budgets SET status = ''approved'' WHERE id = %s', v_b), '42501');
    PERFORM pg_temp.recusa('3 final', format('UPDATE public.orders_budgets SET final_services = 1 WHERE id = %s', v_b), '42501');

    -- 4) Total zero não é enviado
    PERFORM pg_temp.recusa('4 total zero', format('SELECT public.fn_order_budget_submit(%s)', v_b), 'Informe ao menos um valor');

    UPDATE public.orders_budgets SET initial_services = 7000, initial_materials = 3000 WHERE id = v_b;
    INSERT INTO public.orders_budgets_documents (budget_id, title, file_path, file_name, original_file_name, file_size_bytes)
    VALUES (v_b, 'proposta', 'companies/999/outro', 'a.pdf', 'proposta.pdf', 10);
    SELECT count(*) INTO v_n FROM public.orders_budgets_documents
     WHERE budget_id = v_b AND file_path = format('companies/%s/orders/%s/budgets/%s', e[1], v_order, v_b);
    IF v_n <> 1 THEN RAISE EXCEPTION 'TESTE falhou: caminho do anexo não foi corrigido'; END IF;

    -- 6a) Rascunho invisível para outra prestadora, cliente e gestor
    FOREACH v_n IN ARRAY ARRAY[2, 3, 4] LOOP
        PERFORM pg_temp.entrar(u[v_n]);
        IF EXISTS (SELECT 1 FROM public.orders_budgets WHERE id = v_b) THEN
            RAISE EXCEPTION 'TESTE falhou: 6 rascunho visível para o usuário %', v_n;
        END IF;
    END LOOP;

    -- 5) Depois do envio, nada muda
    PERFORM pg_temp.entrar(v_criador);
    PERFORM public.fn_order_budget_submit(v_b);
    UPDATE public.orders_budgets SET initial_services = 1 WHERE id = v_b;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 0 THEN RAISE EXCEPTION 'TESTE falhou: 5 valor inicial alterado após o envio'; END IF;
    PERFORM pg_temp.recusa('5 anexo após envio', format(
        'INSERT INTO public.orders_budgets_documents (budget_id, title, file_path, file_name, original_file_name, file_size_bytes) VALUES (%s, ''x'', ''x'', ''b.pdf'', ''b.pdf'', 1)', v_b),
        'não está mais em rascunho');
    PERFORM pg_temp.recusa('5 remover anexo após envio', format(
        'UPDATE public.orders_budgets_documents SET is_deleted = true WHERE budget_id = %s', v_b), 'não está mais em rascunho');
    PERFORM pg_temp.recusa('5 envio repetido', format('SELECT public.fn_order_budget_submit(%s)', v_b), 'já foi enviado');

    -- 6b) Enviado: outra prestadora não vê; cliente vê o orçamento e o anexo
    PERFORM pg_temp.entrar(v_outro);
    IF EXISTS (SELECT 1 FROM public.orders_budgets WHERE id = v_b)
       OR EXISTS (SELECT 1 FROM public.orders_budgets_documents WHERE budget_id = v_b) THEN
        RAISE EXCEPTION 'TESTE falhou: 6 outra prestadora vê o orçamento';
    END IF;
    PERFORM pg_temp.recusa('6 outra prestadora decide', format('SELECT public.fn_order_budget_reject(%s, ''x'')', v_b), 'não encontrado');
    PERFORM pg_temp.entrar(v_cliente);
    IF NOT EXISTS (SELECT 1 FROM public.orders_budgets_documents WHERE budget_id = v_b) THEN
        RAISE EXCEPTION 'TESTE falhou: 6 cliente do contrato não vê o enviado';
    END IF;

    -- 7) Gestor somente leitura não aprova
    PERFORM pg_temp.entrar(v_gestor);
    PERFORM pg_temp.recusa('7 viewer', format('SELECT public.fn_order_budget_approve(%s, 7000, 3000, 0, NULL)', v_b), 'Sem permissão para decidir');
    EXECUTE 'RESET ROLE';
    UPDATE public.contracts_managers SET role = 'manager' WHERE contract_id = v_contract AND manager_id = v_gestor;
    EXECUTE 'SET LOCAL ROLE authenticated';

    -- 8) Diferença exige justificativa
    PERFORM pg_temp.recusa('8 sem justificativa', format('SELECT public.fn_order_budget_approve(%s, 6000, 2500, 0, ''  '')', v_b), 'Justifique a diferença');
    PERFORM pg_temp.recusa('8 total trocado entre categorias', format('SELECT public.fn_order_budget_approve(%s, 3000, 7000, 0, NULL)', v_b), 'Justifique a diferença');
    PERFORM pg_temp.recusa('8 final zero', format('SELECT public.fn_order_budget_approve(%s, 0, 0, 0, ''x'')', v_b), 'maior que zero');
    PERFORM pg_temp.recusa('8 final nulo', format('SELECT public.fn_order_budget_approve(%s, NULL, 1, 0, ''x'')', v_b), 'inválidos');
    PERFORM pg_temp.recusa('8 final NaN', format('SELECT public.fn_order_budget_approve(%s, ''NaN'', 1, 0, ''x'')', v_b), 'inválidos');
    PERFORM public.fn_order_budget_approve(v_b, 6000, 2500, 0, 'desconto');
    SELECT * INTO r FROM public.orders_budgets WHERE id = v_b;
    IF r.status <> 'approved' OR r.initial_total <> 10000 OR r.final_total <> 8500
       OR r.decided_user_id <> v_gestor OR r.submitted_user_id <> v_criador THEN
        RAISE EXCEPTION 'TESTE falhou: 8 aprovação gravou errado: %', r;
    END IF;

    -- 9) Segunda decisão é recusada
    PERFORM pg_temp.recusa('9 segunda decisão', format('SELECT public.fn_order_budget_reject(%s, ''x'')', v_b), 'já foi decidido');

    -- 10) Só rascunho pode ser excluído
    PERFORM pg_temp.entrar(v_criador);
    UPDATE public.orders_budgets SET is_deleted = true WHERE id = v_b;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 0 THEN RAISE EXCEPTION 'TESTE falhou: 10 excluiu um aprovado'; END IF;
    INSERT INTO public.orders_budgets (order_id, description, budget_date, initial_vehicles) VALUES (v_order, 'TESTE 2', current_date, 5)
    RETURNING id INTO v_b2;
    UPDATE public.orders_budgets SET is_deleted = true WHERE id = v_b2;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 1 THEN RAISE EXCEPTION 'TESTE falhou: 10 não excluiu o rascunho'; END IF;
    PERFORM pg_temp.recusa('10 enviar excluído', format('SELECT public.fn_order_budget_submit(%s)', v_b2), 'não encontrado');

    -- 11) Rejeição exige motivo; valor igual ao inicial dispensa justificativa
    INSERT INTO public.orders_budgets (order_id, description, budget_date, initial_services) VALUES (v_order, 'TESTE 3', current_date, 5)
    RETURNING id INTO v_b;
    PERFORM public.fn_order_budget_submit(v_b);
    INSERT INTO public.orders_budgets (order_id, description, budget_date, initial_services) VALUES (v_order, 'TESTE 4', current_date, 5)
    RETURNING id INTO v_b2;
    PERFORM public.fn_order_budget_submit(v_b2);
    PERFORM pg_temp.entrar(v_gestor);
    PERFORM pg_temp.recusa('11 rejeição sem motivo', format('SELECT public.fn_order_budget_reject(%s, '' '')', v_b), 'Informe o motivo');
    PERFORM public.fn_order_budget_reject(v_b, 'fora do escopo');
    PERFORM public.fn_order_budget_approve(v_b2, 5, 0, 0, NULL);
    SELECT * INTO r FROM public.orders_budgets WHERE id = v_b;
    IF r.status <> 'rejected' OR r.final_total IS NOT NULL THEN RAISE EXCEPTION 'TESTE falhou: 11 rejeição'; END IF;

    -- 12) NaN não é valor
    PERFORM pg_temp.entrar(v_criador);
    PERFORM pg_temp.recusa('12 inicial NaN', format(
        'INSERT INTO public.orders_budgets (order_id, description, budget_date, initial_services) VALUES (%s, ''x'', current_date, ''NaN'')', v_order),
        '23514');

    -- 13) A empresa da equipe vale mais que users.company_id (mesma regra do app)
    INSERT INTO public.orders_budgets (order_id, description, budget_date) VALUES (v_order, 'TESTE 5', current_date)
    RETURNING id INTO v_b;
    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claim.sub', '', true);
    PERFORM set_config('request.jwt.claims', '', true);
    UPDATE public.cfg_teams SET company_id = e[2] WHERE id = v_team;
    UPDATE public.users SET team_id = v_team, company_id = e[1] WHERE id = v_criador;
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM pg_temp.entrar(v_criador);
    IF EXISTS (SELECT 1 FROM public.orders_budgets WHERE id = v_b) THEN
        RAISE EXCEPTION 'TESTE falhou: 13 quem mudou de equipe ainda vê o rascunho da empresa antiga';
    END IF;
    INSERT INTO public.orders_budgets (order_id, description, budget_date) VALUES (v_order, 'TESTE 6', current_date)
    RETURNING id INTO v_b;
    IF NOT EXISTS (SELECT 1 FROM public.orders_budgets WHERE id = v_b AND company_id = e[2]) THEN
        RAISE EXCEPTION 'TESTE falhou: 13 a empresa gravada não é a da equipe';
    END IF;

    EXECUTE 'RESET ROLE';
    RAISE NOTICE 'TESTE da 20261255: tudo certo';
END $$;

ROLLBACK;
