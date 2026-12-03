-- Teste da 20261222 (rodar DEPOIS de aplicar). NÃO grava nada: tudo é desfeito.
-- Sucesso = aviso "TESTE OK".
BEGIN;
DO $$
DECLARE
    v_contract bigint; v_service bigint; v_id bigint; v_d numeric; v_t numeric;
    v_item bigint; v_ov bigint; v_negado boolean := false;
BEGIN
    SELECT contract_id, service_id INTO v_contract, v_service
      FROM public.contracts_services WHERE contract_id IS NOT NULL LIMIT 1;
    UPDATE public.contracts SET discount_factor_services = 0.8 WHERE id = v_contract;
    SELECT COALESCE(max(id), 0) + 1000 INTO v_id FROM public.contracts_services;
    INSERT INTO public.contracts_services (id, contract_id, service_id, value_unit, amount, discount)
    OVERRIDING SYSTEM VALUE VALUES (v_id, v_contract, v_service, 100, 2, 1);
    SELECT discount, value_total INTO v_d, v_t FROM public.contracts_services WHERE id = v_id;
    IF v_d <> 0.8 OR v_t <> 160 THEN RAISE EXCEPTION 'TESTE falhou (1): herança % %', v_d, v_t; END IF;

    UPDATE public.contracts SET discount_factor_services = 0.9 WHERE id = v_contract;
    SELECT discount, value_total INTO v_d, v_t FROM public.contracts_services WHERE id = v_id;
    IF v_d <> 0.9 OR v_t <> 180 THEN RAISE EXCEPTION 'TESTE falhou (2): propagação % %', v_d, v_t; END IF;

    BEGIN
        UPDATE public.contracts SET discount_factor_odometer = 0 WHERE id = v_contract;
    EXCEPTION WHEN check_violation THEN v_negado := true;
    END;
    IF NOT v_negado THEN RAISE EXCEPTION 'TESTE falhou (3): aceitou A/D zero'; END IF;

    SELECT s.id, s.ov_id INTO v_item, v_ov
      FROM public.orders_visits_services s
      JOIN public.orders_visits v ON v.id = s.ov_id AND v.ov_is_filed
     LIMIT 1;
    IF v_item IS NULL THEN
        RAISE NOTICE 'TESTE: sem visita arquivada com serviço; bloqueio não verificado';
    ELSE
        v_negado := false;
        BEGIN
            UPDATE public.orders_visits_services SET discount = COALESCE(discount, 1) + 0.01 WHERE id = v_item;
        EXCEPTION WHEN raise_exception THEN v_negado := SQLERRM LIKE 'Visita arquivada: o A/D%';
        END;
        IF NOT v_negado THEN RAISE EXCEPTION 'TESTE falhou (4): A/D alterado em visita arquivada'; END IF;
    END IF;
    RAISE NOTICE 'TESTE OK';
END $$;
ROLLBACK;
