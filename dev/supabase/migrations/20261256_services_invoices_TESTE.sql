-- Teste da 20261256 (rodar DEPOIS de aplicar). NÃO grava nada: tudo é desfeito.
-- Sucesso = aviso "TESTE OK". (Sequências podem avançar; é inofensivo.)
-- Usa uma visita aberta e dois usuários comuns reais, alterados só dentro da transação.
BEGIN;

-- Roda o comando e exige que ele seja recusado com a mensagem esperada.
CREATE FUNCTION pg_temp.recusa(p_sql text, p_msg text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_err text;
BEGIN
    BEGIN EXECUTE p_sql; EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    IF v_err IS NULL THEN RAISE EXCEPTION 'TESTE falhou: deveria recusar (%) em: %', p_msg, p_sql; END IF;
    IF position(p_msg in v_err) = 0 THEN RAISE EXCEPTION 'TESTE falhou: esperava "%", veio "%"', p_msg, v_err; END IF;
END $$;
CREATE FUNCTION pg_temp.confere(p_ok boolean, p_msg text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'TESTE falhou: %', p_msg; END IF; END $$;
CREATE FUNCTION pg_temp.entra(p_uuid uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uuid, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', p_uuid::text, true);
END $$;
CREATE FUNCTION pg_temp.saldo(p_id bigint) RETURNS numeric LANGUAGE sql AS $$
    SELECT amount - public.fc_services_invoice_used(id) FROM public.services_invoices WHERE id = p_id $$;

DO $$
DECLARE
    v_super uuid; v_u1 record; v_u2 record; v_emp bigint; v_emp2 bigint; v_ov bigint; v_o bigint; v_srv bigint;
    v_prest bigint; v_forn bigint; v_outro bigint; v_nf bigint; v_nf2 bigint; v_nf3 bigint; v_s1 bigint; v_s2 bigint;
    v_antes numeric; v_total numeric; v_nota jsonb; r record; v_n bigint; v_err text;
BEGIN
    SELECT uuid INTO v_super FROM public.users WHERE is_admin_super AND uuid IS NOT NULL LIMIT 1;
    SELECT id, uuid, profile_id INTO v_u1 FROM public.users
     WHERE NOT COALESCE(is_admin_super, false) AND uuid IS NOT NULL AND profile_id IS NOT NULL ORDER BY id LIMIT 1;
    SELECT id, uuid INTO v_u2 FROM public.users
     WHERE NOT COALESCE(is_admin_super, false) AND uuid IS NOT NULL AND id <> v_u1.id ORDER BY id LIMIT 1;
    SELECT v.id, v.o_id INTO v_ov, v_o FROM public.orders_visits v JOIN public.orders o ON o.id = v.o_id
     WHERE NOT COALESCE(v.is_deleted, false) AND NOT COALESCE(v.is_canceled, false) AND NOT COALESCE(v.ov_is_filed, false)
       AND COALESCE(v.ov_costs_status, '') <> 'approved' AND o.status_id IS DISTINCT FROM 7
     ORDER BY v.id DESC LIMIT 1;
    SELECT min(id) INTO v_srv FROM public.cfg_services;
    IF v_super IS NULL OR v_u1.id IS NULL OR v_u2.id IS NULL OR v_ov IS NULL OR v_srv IS NULL THEN
        RAISE EXCEPTION 'TESTE falhou: precisa de super admin, dois usuários comuns, visita aberta e serviço';
    END IF;

    -- Cenário: u1 na prestadora da OS, só com NF de serviço e custos; u2 em outra empresa.
    INSERT INTO public.cfg_companies (code, description) VALUES ('TST-NFS', 'Teste NF serviço') RETURNING id INTO v_emp;
    INSERT INTO public.cfg_companies (code, description) VALUES ('TST-NFC', 'Teste cliente') RETURNING id INTO v_emp2;
    UPDATE public.orders SET provider_company_id = v_emp WHERE id = v_o;
    UPDATE public.users SET company_id = v_emp WHERE id = v_u1.id;
    UPDATE public.users SET company_id = v_emp2, profile_id = v_u1.profile_id WHERE id = v_u2.id;
    DELETE FROM public.cfg_profiles_access WHERE profile_id = v_u1.profile_id
       AND route_id IN (SELECT id FROM public.cfg_routes WHERE route_key IN ('materials_invoices', 'services_invoices', 'orders_visits_costs'));
    INSERT INTO public.cfg_profiles_access (profile_id, route_id, can_view, can_create, can_edit, can_delete)
    SELECT v_u1.profile_id, id, true, true, true, true FROM public.cfg_routes WHERE route_key IN ('services_invoices', 'orders_visits_costs');
    SELECT count(*) INTO v_n FROM public.cfg_profiles_access a JOIN public.cfg_routes c ON c.id = a.route_id
     WHERE a.profile_id = v_u1.profile_id AND c.route_key IN ('services_invoices', 'orders_visits_costs');
    PERFORM pg_temp.confere(v_n = 2, 'faltam as rotas services_invoices e orders_visits_costs');

    INSERT INTO public.materials_suppliers (provider_company_id, document, name) VALUES (v_emp, '11222333000181', 'Só fornecedor') RETURNING id INTO v_forn;
    PERFORM pg_temp.confere((SELECT supplier_type = 'supplier' FROM public.materials_suppliers WHERE id = v_forn), 'cadastro sem tipo deveria ser supplier');
    INSERT INTO public.materials_suppliers (provider_company_id, document, name, supplier_type)
    VALUES (v_emp, '12345678000195', 'Prestador X', 'service') RETURNING id INTO v_prest;
    INSERT INTO public.materials_suppliers (provider_company_id, name, supplier_type) VALUES (v_emp2, 'Prestador de outra', 'service') RETURNING id INTO v_outro;

    PERFORM pg_temp.entra(v_u1.uuid);
    v_nota := jsonb_build_object('supplier_id', v_prest, 'number', '154', 'issued_at', '2026-12-10',
        'description', 'Mecânica', 'amount', 5000, 'file_path', 'materials/invoices/1/services/a.pdf', 'file_name', 'a.pdf');

    -- NF: sem PDF não finaliza; repetida é recusada; finalizada não se edita.
    v_nf := public.fn_services_invoice_save(NULL, v_nota - 'file_path');
    PERFORM pg_temp.recusa(format('SELECT public.fn_services_invoice_finalize(%s)', v_nf), 'Anexe o PDF');
    PERFORM public.fn_services_invoice_save(v_nf, v_nota);
    PERFORM pg_temp.recusa(format('SELECT public.fn_services_invoice_save(NULL, %L)', v_nota || '{"number":"000.154"}'), 'ux_services_invoices_number');
    PERFORM pg_temp.recusa(format('SELECT public.fn_services_invoice_save(NULL, %L)', v_nota || jsonb_build_object('supplier_id', v_forn, 'number', '9')), 'só de fornecedor');
    PERFORM pg_temp.recusa(format('SELECT public.fn_services_invoice_save(NULL, %L)', v_nota || jsonb_build_object('supplier_id', v_outro)), 'Sem permissão');

    INSERT INTO public.orders_visits_services (ov_id, service_id, amount, value_unit, discount, is_deleted)
    VALUES (v_ov, v_srv, 7.70, 47.49, 0.9, false) RETURNING id INTO v_s1;
    INSERT INTO public.orders_visits_services (ov_id, service_id, amount, value_unit, discount, is_deleted)
    VALUES (v_ov, v_srv, 1, 300, 1, false) RETURNING id INTO v_s2;
    SELECT ov_services_value INTO v_antes FROM public.orders_visits WHERE id = v_ov;
    SELECT value_total INTO v_total FROM public.orders_visits_services WHERE id = v_s1;

    PERFORM pg_temp.recusa(format('SELECT public.fn_visit_service_invoice_link(%s, %s)', v_s1, v_nf), 'Só NF finalizada');
    PERFORM public.fn_services_invoice_finalize(v_nf);
    PERFORM pg_temp.recusa(format('SELECT public.fn_services_invoice_save(%s, %L)', v_nf, v_nota), 'finalizada não pode');

    -- 7,70 × 47,49 = 365,67, sem o A/D, e sem mexer na cobrança.
    PERFORM public.fn_visit_service_invoice_link(v_s1, v_nf);
    PERFORM pg_temp.confere(pg_temp.saldo(v_nf) = 4634.33, 'saldo após associar ' || pg_temp.saldo(v_nf));
    PERFORM pg_temp.confere((SELECT value_unit = 47.49 AND discount = 0.9 AND value_total = v_total FROM public.orders_visits_services WHERE id = v_s1), 'associação mudou o serviço');
    PERFORM pg_temp.confere((SELECT ov_services_value IS NOT DISTINCT FROM v_antes FROM public.orders_visits WHERE id = v_ov), 'associação mudou a visita');
    UPDATE public.orders_visits_services SET amount = 8 WHERE id = v_s1;
    PERFORM pg_temp.confere(pg_temp.saldo(v_nf) = 4620.08, 'abatido não acompanhou a quantidade');
    PERFORM pg_temp.recusa(format('SELECT public.fn_services_invoice_cancel(%s)', v_nf), 'já usada');

    -- Limite do saldo: NF de 400.
    v_nf2 := public.fn_services_invoice_save(NULL, v_nota || '{"number":"200","amount":400}');
    PERFORM public.fn_services_invoice_finalize(v_nf2);
    PERFORM public.fn_visit_service_invoice_link(v_s2, v_nf2);
    PERFORM pg_temp.recusa(format('SELECT public.fn_visit_service_invoice_link(%s, %s)', v_s1, v_nf2), 'Saldo insuficiente na NF. Disponível: R$ 100,00');
    UPDATE public.orders_visits_services SET value_unit = 400 WHERE id = v_s2;
    PERFORM pg_temp.recusa(format('UPDATE public.orders_visits_services SET value_unit = 400.01 WHERE id = %s', v_s2), 'não tem saldo para este valor');
    PERFORM pg_temp.confere((SELECT value_unit = 400 FROM public.orders_visits_services WHERE id = v_s2), 'aumento recusado foi gravado');
    UPDATE public.orders_visits_services SET value_unit = 50 WHERE id = v_s2;

    -- Trocar devolve o saldo da primeira; serviço sem valor não associa.
    PERFORM public.fn_visit_service_invoice_link(v_s2, v_nf);
    PERFORM pg_temp.confere(pg_temp.saldo(v_nf2) = 400 AND pg_temp.saldo(v_nf) = 4570.08, 'troca de NF');
    PERFORM public.fn_visit_service_invoice_unlink(v_s2);
    PERFORM pg_temp.confere(pg_temp.saldo(v_nf) = 4620.08, 'remover associação');
    UPDATE public.orders_visits_services SET amount = 0 WHERE id = v_s2;
    PERFORM pg_temp.recusa(format('SELECT public.fn_visit_service_invoice_link(%s, %s)', v_s2, v_nf), 'Informe quantidade e valor');
    UPDATE public.orders_visits_services SET amount = 1 WHERE id = v_s2;

    -- Número para o PDF, e leitura pela RLS.
    PERFORM set_config('role', 'authenticated', true);
    SELECT count(*) INTO v_n FROM public.services_invoices WHERE id IN (v_nf, v_nf2);
    PERFORM pg_temp.confere(v_n = 2, 'quem tem permissão deveria ver as NFs');
    SELECT count(*) INTO v_n FROM public.materials_suppliers WHERE id = v_forn;
    PERFORM pg_temp.confere(v_n = 0, 'só NF de serviço não deveria ver fornecedor de material');
    PERFORM pg_temp.recusa(format('INSERT INTO public.orders_visits_services_invoices (ovs_id, invoice_id) VALUES (%s, %s)', v_s2, v_nf), 'permission denied');
    PERFORM pg_temp.recusa(format('UPDATE public.services_invoices SET amount = 1 WHERE id = %s', v_nf), 'permission denied');
    PERFORM pg_temp.entra(v_u2.uuid);
    SELECT (SELECT count(*) FROM public.services_invoices) + (SELECT count(*) FROM public.orders_visits_services_invoices) INTO v_n;
    PERFORM pg_temp.confere(v_n = 0, 'outra empresa vê NF ou associação');
    SELECT * INTO r FROM public.fn_visit_service_invoice_numbers(v_ov) WHERE ovs_id = v_s1;
    PERFORM pg_temp.confere(r.number = '154', 'número da NF para o PDF');
    PERFORM pg_temp.recusa(format('SELECT public.fn_visit_service_invoice_link(%s, %s)', v_s2, v_nf), 'Sem permissão');
    PERFORM pg_temp.recusa(format('SELECT public.fn_visit_service_invoice_unlink(%s)', v_s1), 'Sem permissão');
    PERFORM pg_temp.recusa(format('SELECT public.fn_services_invoice_cancel(%s)', v_nf2), 'Sem permissão');
    PERFORM set_config('role', 'none', true);

    -- NF de outra prestadora (o super admin vê as duas).
    PERFORM pg_temp.entra(v_super);
    v_nf3 := public.fn_services_invoice_save(NULL, v_nota || jsonb_build_object('supplier_id', v_outro));
    PERFORM public.fn_services_invoice_finalize(v_nf3);
    PERFORM pg_temp.recusa(format('SELECT public.fn_visit_service_invoice_link(%s, %s)', v_s2, v_nf3), 'não é da prestadora');

    -- CNPJ já cadastrado com o outro tipo.
    PERFORM pg_temp.entra(v_u1.uuid);
    SELECT * INTO r FROM public.fn_supplier_type_conflict(v_emp, '11222333000181', 'service');
    PERFORM pg_temp.confere(r.id = v_forn, 'conflito de tipo não encontrado');
    SELECT count(*) INTO v_n FROM public.fn_supplier_type_conflict(v_emp, '12345678000195', 'service');
    PERFORM pg_temp.confere(v_n = 0, 'mesmo tipo não é conflito');
    PERFORM public.fn_supplier_add_type(v_forn, 'service');
    PERFORM pg_temp.confere((SELECT supplier_type = 'both' FROM public.materials_suppliers WHERE id = v_forn), 'não virou ambos');

    -- Tipo e exclusão respeitam as NFs existentes.
    PERFORM pg_temp.recusa(format('UPDATE public.materials_suppliers SET supplier_type = ''supplier'' WHERE id = %s', v_prest), 'NFs de serviço');
    PERFORM pg_temp.recusa(format('UPDATE public.materials_suppliers SET is_deleted = true WHERE id = %s', v_prest), 'NFs de serviço');
    PERFORM pg_temp.recusa(format('INSERT INTO public.materials_invoices (provider_company_id, supplier_id, number, issued_at, warehouse_id)
        VALUES (%s, %s, ''1'', ''2026-12-01'', (SELECT min(id) FROM public.warehouses))', v_emp, v_prest), 'só de prestador');
    INSERT INTO public.materials_invoices (provider_company_id, supplier_id, number, issued_at, warehouse_id)
    VALUES (v_emp, v_forn, '1', '2026-12-01', (SELECT min(id) FROM public.warehouses));
    PERFORM pg_temp.recusa(format('UPDATE public.materials_suppliers SET supplier_type = ''service'' WHERE id = %s', v_forn), 'NFs de entrada');

    -- Custos aprovados travam a NF.
    UPDATE public.orders_visits SET ov_costs_status = 'approved' WHERE id = v_ov;
    PERFORM pg_temp.recusa(format('SELECT public.fn_visit_service_invoice_link(%s, %s)', v_s2, v_nf), 'não aceita alteração');
    PERFORM pg_temp.recusa(format('SELECT public.fn_visit_service_invoice_unlink(%s)', v_s1), 'não aceita alteração');
    UPDATE public.orders_visits SET ov_costs_status = 'pending' WHERE id = v_ov;

    -- Devolução: exclusão lógica e física do serviço, e cancelamento da visita.
    PERFORM public.fn_visit_service_invoice_link(v_s2, v_nf);
    UPDATE public.orders_visits_services SET is_deleted = true WHERE id = v_s2;
    PERFORM pg_temp.confere(pg_temp.saldo(v_nf) = 4620.08, 'exclusão lógica não devolveu');
    PERFORM pg_temp.recusa(format('SELECT public.fn_visit_service_invoice_link(%s, %s)', v_s2, v_nf), 'Serviço da visita não encontrado');
    DELETE FROM public.orders_visits_services WHERE id = v_s1;
    PERFORM pg_temp.confere(pg_temp.saldo(v_nf) = 5000, 'exclusão física não devolveu');
    INSERT INTO public.orders_visits_services (ov_id, service_id, amount, value_unit, discount, is_deleted)
    VALUES (v_ov, v_srv, 1, 100, 1, false) RETURNING id INTO v_s1;
    PERFORM public.fn_visit_service_invoice_link(v_s1, v_nf);
    UPDATE public.orders_visits SET is_canceled = true WHERE id = v_ov;
    PERFORM pg_temp.confere(pg_temp.saldo(v_nf) = 5000, 'cancelar a visita não devolveu');
    UPDATE public.orders_visits SET is_canceled = false WHERE id = v_ov;
    PERFORM public.fn_visit_service_invoice_link(v_s1, v_nf);
    UPDATE public.orders SET status_id = 7 WHERE id = v_o;
    PERFORM pg_temp.confere(pg_temp.saldo(v_nf) = 5000, 'cancelar a OS não devolveu');

    -- Sem uso, a NF pode ser excluída e o número fica livre.
    PERFORM public.fn_services_invoice_cancel(v_nf);
    PERFORM public.fn_services_invoice_save(NULL, v_nota);

    RAISE NOTICE 'TESTE OK';
END $$;
ROLLBACK;
