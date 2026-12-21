-- Teste da 20261266 (rodar DEPOIS de aplicar). NÃO grava nada: tudo é desfeito.
-- Sucesso = aviso "TESTE OK". (Sequências podem avançar; é inofensivo.)
-- Usa duas visitas reais com OS e contrato, aprovadas só dentro da transação.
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
-- Deixa a visita com custos aprovados e snapshot preenchido.
CREATE FUNCTION pg_temp.aprova(p_ov bigint, p_user bigint) RETURNS void LANGUAGE sql AS $$
    UPDATE public.orders_visits
       SET ov_costs_status = 'approved', ov_costs_approved_at = timezone('America/Sao_Paulo', now()),
           ov_costs_approved_user_id = p_user, ov_costs_approved_total = 100, ov_costs_approved_services = 60,
           ov_costs_approved_materials = 30, ov_costs_approved_vehicles = 10,
           ov_costs_vehicle_pending = true, ov_costs_vehicle_estimated = 10,
           ov_is_filed = false, is_canceled = false, is_deleted = false
     WHERE id = p_ov $$;

DO $$
DECLARE
    v_super record; v_ger record; v_viewer record; v_fora record;
    v_ov bigint; v_ov2 bigint; v_contrato bigint; v_outro_contrato bigint;
    v_emp bigint; v_srv bigint; v_forn bigint; v_nf bigint; v_s1 bigint; r record;
BEGIN
    SELECT id, uuid INTO v_super FROM public.users WHERE is_admin_super AND uuid IS NOT NULL ORDER BY id LIMIT 1;
    SELECT id, uuid INTO v_ger FROM public.users
     WHERE NOT COALESCE(is_admin_super, false) AND uuid IS NOT NULL ORDER BY id LIMIT 1;
    SELECT id, uuid INTO v_viewer FROM public.users
     WHERE NOT COALESCE(is_admin_super, false) AND uuid IS NOT NULL AND id <> v_ger.id ORDER BY id LIMIT 1;
    SELECT id, uuid INTO v_fora FROM public.users
     WHERE NOT COALESCE(is_admin_super, false) AND uuid IS NOT NULL AND id NOT IN (v_ger.id, v_viewer.id) ORDER BY id LIMIT 1;
    SELECT v.id, o.contract_id INTO v_ov, v_contrato FROM public.orders_visits v JOIN public.orders o ON o.id = v.o_id
     WHERE o.contract_id IS NOT NULL AND NOT COALESCE(v.is_deleted, false) ORDER BY v.id DESC LIMIT 1;
    SELECT v.id INTO v_ov2 FROM public.orders_visits v JOIN public.orders o ON o.id = v.o_id
     WHERE o.contract_id IS NOT NULL AND v.id <> v_ov AND NOT COALESCE(v.is_deleted, false) ORDER BY v.id DESC LIMIT 1;
    SELECT id INTO v_outro_contrato FROM public.contracts WHERE id <> v_contrato ORDER BY id LIMIT 1;
    SELECT min(id) INTO v_emp FROM public.cfg_companies;
    SELECT min(id) INTO v_srv FROM public.cfg_services;
    IF v_super.id IS NULL OR v_fora.id IS NULL OR v_ov2 IS NULL OR v_outro_contrato IS NULL OR v_srv IS NULL THEN
        RAISE EXCEPTION 'TESTE falhou: precisa de super admin, três usuários comuns, duas visitas com contrato, dois contratos e um serviço';
    END IF;

    -- Gestor e viewer no contrato da visita; o usuário "de fora" é gestor de outro contrato.
    DELETE FROM public.contracts_managers WHERE manager_id IN (v_ger.id, v_viewer.id, v_fora.id);
    INSERT INTO public.contracts_managers (contract_id, manager_id, role, is_deleted) VALUES
        (v_contrato, v_ger.id, 'manager', false),
        (v_contrato, v_viewer.id, 'viewer', false),
        (v_outro_contrato, v_fora.id, 'manager', false);
    -- Serviço com nota vinculada, montado antes de aprovar a visita (não bloqueia o estorno).
    INSERT INTO public.materials_suppliers (provider_company_id, name, supplier_type)
    VALUES (v_emp, 'Prestador teste estorno', 'service') RETURNING id INTO v_forn;
    INSERT INTO public.services_invoices (provider_company_id, supplier_id, number, issued_at, description, amount, status)
    VALUES (v_emp, v_forn, 'EST-1', '2026-12-21', 'Teste estorno', 1000, 'finalized') RETURNING id INTO v_nf;
    INSERT INTO public.orders_visits_services (ov_id, service_id, amount, value_unit, discount, is_deleted)
    VALUES (v_ov, v_srv, 1, 10, 1, false) RETURNING id INTO v_s1;
    INSERT INTO public.orders_visits_services_invoices (ovs_id, invoice_id) VALUES (v_s1, v_nf);
    PERFORM pg_temp.aprova(v_ov, v_super.id);

    -- Sem permissão: viewer e gestor de outro contrato.
    PERFORM pg_temp.entra(v_viewer.uuid);
    PERFORM pg_temp.recusa(format('SELECT public.fc_visit_costs_revert(%s, %L)', v_ov, 'erro'), 'Só o gestor do contrato ou o administrador pode estornar a aprovação.');
    PERFORM pg_temp.entra(v_fora.uuid);
    PERFORM pg_temp.recusa(format('SELECT public.fc_visit_costs_revert(%s, %L)', v_ov, 'erro'), 'Só o gestor do contrato ou o administrador pode estornar a aprovação.');

    -- Motivo vazio, visita inexistente, arquivada.
    PERFORM pg_temp.entra(v_ger.uuid);
    PERFORM pg_temp.recusa(format('SELECT public.fc_visit_costs_revert(%s, %L)', v_ov, '   '), 'Informe o motivo do estorno.');
    PERFORM pg_temp.recusa('SELECT public.fc_visit_costs_revert(-1, ''erro'')', 'Visita não encontrada.');
    UPDATE public.orders_visits SET ov_is_filed = true WHERE id = v_ov;
    PERFORM pg_temp.recusa(format('SELECT public.fc_visit_costs_revert(%s, %L)', v_ov, 'erro'), 'Visita arquivada, cancelada ou excluída não aceita estorno.');
    UPDATE public.orders_visits SET ov_is_filed = false WHERE id = v_ov;

    -- Visita aprovada não aceita alteração de NF (trava que já existe).
    PERFORM pg_temp.recusa(format('SELECT public.fc_visit_service_open(%s)', v_s1), 'Esta visita não aceita alteração de NF.');

    -- Estorno pelo gestor.
    PERFORM public.fc_visit_costs_revert(v_ov, '  valor do material errado  ');
    SELECT * INTO r FROM public.orders_visits WHERE id = v_ov;
    PERFORM pg_temp.confere(r.ov_costs_status = 'rejected', 'status deveria ser rejected, veio ' || r.ov_costs_status);
    PERFORM pg_temp.confere(r.ov_costs_rejection_reason = 'valor do material errado', 'motivo da rejeição: ' || COALESCE(r.ov_costs_rejection_reason, 'NULL'));
    PERFORM pg_temp.confere(r.ov_costs_reverted_reason = 'valor do material errado', 'motivo do estorno');
    PERFORM pg_temp.confere(r.ov_costs_reverted_at IS NOT NULL AND r.ov_costs_rejected_at = r.ov_costs_reverted_at, 'rejected_at deveria ser igual a reverted_at');
    PERFORM pg_temp.confere(r.ov_costs_rejected_user_id = v_ger.id AND r.ov_costs_reverted_user_id = v_ger.id, 'usuário do estorno');
    PERFORM pg_temp.confere(r.ov_costs_approved_at IS NULL AND r.ov_costs_approved_user_id IS NULL, 'carimbo de aprovação não foi limpo');
    PERFORM pg_temp.confere(r.ov_costs_approved_total IS NULL AND r.ov_costs_approved_services IS NULL
        AND r.ov_costs_approved_materials IS NULL AND r.ov_costs_approved_vehicles IS NULL, 'snapshot não foi limpo');
    PERFORM pg_temp.confere(r.ov_costs_vehicle_pending = false AND r.ov_costs_vehicle_estimated IS NULL, 'transporte pendente não foi limpo');

    -- Nota vinculada não bloqueia: o vínculo continua e a NF volta a aceitar alteração.
    PERFORM pg_temp.confere(EXISTS (SELECT 1 FROM public.orders_visits_services_invoices WHERE ovs_id = v_s1 AND invoice_id = v_nf), 'estorno apagou o vínculo da nota');
    PERFORM public.fc_visit_service_open(v_s1);

    -- Segundo estorno na mesma visita.
    PERFORM pg_temp.recusa(format('SELECT public.fc_visit_costs_revert(%s, %L)', v_ov, 'de novo'), 'Só é possível estornar custos aprovados.');

    -- Admin super estorna visita de contrato em que não é gestor.
    PERFORM pg_temp.aprova(v_ov2, v_super.id);
    PERFORM pg_temp.entra(v_super.uuid);
    PERFORM public.fc_visit_costs_revert(v_ov2, 'conferência');
    PERFORM pg_temp.confere((SELECT ov_costs_status = 'rejected' FROM public.orders_visits WHERE id = v_ov2), 'admin super não estornou');

    RAISE NOTICE 'TESTE OK';
END $$;

ROLLBACK;
