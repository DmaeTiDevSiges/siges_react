-- Teste da 20261283 (rodar DEPOIS de aplicar). NÃO grava nada: tudo é desfeito.
-- Sucesso = aviso "TESTE OK". (Sequências podem avançar; é inofensivo.)
-- Dados fictícios com ids 900000000+ e período de 2001, longe dos dados reais.
BEGIN;
-- Sem gatilhos dentro do teste: nada de avisos, contadores nem recálculo de custos.
SET LOCAL session_replication_role = replica;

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
CREATE FUNCTION pg_temp.soma(p jsonb) RETURNS numeric LANGUAGE sql AS $$
    SELECT COALESCE(sum((x->>'cost')::numeric), 0) FROM jsonb_array_elements(p) x $$;
-- OS com uma visita e um ativo.
CREATE FUNCTION pg_temp.os(p_id bigint, p_contract bigint, p_cause bigint, p_asset bigint, p_start timestamp, p_cost numeric)
RETURNS void LANGUAGE sql AS $$
    INSERT INTO public.orders (id, contract_id, cause_reason_id, order_mask, unit_id, provider_company_id, is_deleted)
    VALUES (p_id, p_contract, p_cause::smallint, 'T' || p_id, 900000001, 900000001, false);
    INSERT INTO public.orders_visits (id, o_id, ov_started_at, ov_ended_at, is_deleted, is_canceled)
    VALUES (p_id, p_id, p_start, p_start + interval '1 hour', false, false);
    INSERT INTO public.orders_visits_assets (id, ov_id, o_id, asset_id, total_value, is_deleted)
    VALUES (p_id, p_id, p_id, p_asset, p_cost, false);
$$;

DO $$
DECLARE
    b CONSTANT bigint := 900000000;
    u_super uuid := gen_random_uuid(); u_ger uuid := gen_random_uuid();
    u_sem uuid := gen_random_uuid(); u_fora uuid := gen_random_uuid();
    c_corr bigint; c_prev bigint; t_div bigint; v_rota bigint; r jsonb; o jsonb;
BEGIN
    SELECT id INTO c_corr FROM public.cfg_orders_causes_reasons WHERE upper(btrim(description)) = 'CORRETIVA' LIMIT 1;
    SELECT id INTO c_prev FROM public.cfg_orders_causes_reasons WHERE upper(btrim(description)) = 'PREVENTIVA' LIMIT 1;
    SELECT id INTO t_div FROM public.cfg_assets_types WHERE upper(btrim(description)) = 'DIVERSOS' LIMIT 1;
    SELECT id INTO v_rota FROM public.cfg_routes WHERE route_key = 'dashboard_assets';
    PERFORM pg_temp.confere(c_corr IS NOT NULL AND c_prev IS NOT NULL AND t_div IS NOT NULL AND v_rota IS NOT NULL, 'cadastros de base');

    INSERT INTO public.cfg_companies (id, description) VALUES (b + 1, 'Prestadora teste');
    INSERT INTO public.units (id, description, created_at) VALUES (b + 1, 'Unidade teste', '2001-01-01');
    INSERT INTO public.cfg_assets_types (id, description, is_deleted) VALUES (b + 1, 'BOMBA TESTE', false);
    INSERT INTO public.contracts (id, description, is_manual_visit_start_end) VALUES (b + 1, 'Contrato A', false), (b + 2, 'Contrato B', false);
    INSERT INTO public.assets (id, description, type_id, unit_id, brand, created_user_id, is_deleted) VALUES
        (b + 1, 'Bomba teste', b + 1, b + 1, ' marca x ', 1, false),
        (b + 2, 'Diversos teste', t_div, b + 1, NULL, 1, false),
        (b + 3, 'Bomba do contrato B', b + 1, b + 1, 'Marca X', 1, false),
        (b + 4, 'Bomba parada', b + 1, b + 1, 'Marca X', 1, false);
    INSERT INTO public.cfg_profiles (id, description) VALUES (b + 1, 'Com permissão'), (b + 2, 'Sem permissão');
    INSERT INTO public.cfg_profiles_access (id, profile_id, route_id, can_view) VALUES (b + 1, b + 1, v_rota, true);
    INSERT INTO public.users (id, uuid, email, created_at, profile_id, is_admin_super) VALUES
        (b + 1, u_super, 'super@teste.invalid', '2001-01-01', b + 2, true),
        (b + 2, u_ger,   'gestor@teste.invalid', '2001-01-01', b + 1, false),
        (b + 3, u_sem,   'sem@teste.invalid', '2001-01-01', b + 2, false),
        (b + 4, u_fora,  'fora@teste.invalid', '2001-01-01', b + 1, false);
    INSERT INTO public.contracts_managers (id, contract_id, manager_id, role, is_deleted) VALUES
        (b + 1, b + 1, b + 2, 'manager', false), (b + 2, b + 2, b + 2, 'manager', true), (b + 3, b + 1, b + 3, 'manager', false);

    -- 1: corretiva com duas visitas (10 + 20). 2: preventiva. 3: Diversos. 4: contrato B. 5: sem contrato.
    PERFORM pg_temp.os(b + 1, b + 1, c_corr, b + 1, '2001-06-01 08:00', 10);
    INSERT INTO public.orders_visits (id, o_id, ov_started_at, ov_ended_at, is_deleted, is_canceled)
    VALUES (b + 11, b + 1, '2001-06-03 08:00', '2001-06-03 10:00', false, false);
    INSERT INTO public.orders_visits_assets (id, ov_id, o_id, asset_id, total_value, is_deleted)
    VALUES (b + 11, b + 11, b + 1, b + 1, 20, false);
    PERFORM pg_temp.os(b + 2, b + 1, c_prev, b + 1, '2001-06-05 08:00', 40);
    PERFORM pg_temp.os(b + 3, b + 1, c_corr, b + 2, '2001-06-06 08:00', 80);
    PERFORM pg_temp.os(b + 4, b + 2, c_corr, b + 3, '2001-06-07 08:00', 160);
    PERFORM pg_temp.os(b + 5, NULL, c_corr, b + 1, '2001-06-08 08:00', 320);
    -- 6: cancelada. 7: excluída. 8: custo rejeitado. 9: sem causa. 10: período anterior. 12: último minuto do período.
    PERFORM pg_temp.os(b + 6, b + 1, c_corr, b + 1, '2001-06-09 08:00', 1000);
    UPDATE public.orders_visits SET is_canceled = true WHERE id = b + 6;
    PERFORM pg_temp.os(b + 7, b + 1, c_corr, b + 1, '2001-06-10 08:00', 1000);
    UPDATE public.orders_visits SET is_deleted = true WHERE id = b + 7;
    PERFORM pg_temp.os(b + 8, b + 1, c_corr, b + 1, '2001-06-11 08:00', 1000);
    UPDATE public.orders_visits SET ov_costs_status = 'rejected' WHERE id = b + 8;
    PERFORM pg_temp.os(b + 9, b + 1, NULL, b + 1, '2001-06-12 08:00', 5);
    PERFORM pg_temp.os(b + 10, b + 1, c_corr, b + 1, '2001-05-20 08:00', 7);
    PERFORM pg_temp.os(b + 12, b + 1, c_prev, b + 1, '2001-06-30 23:59', 1);
    -- Depois do período: a OS 8 continua e surge a 13. 14: ativo atendido só muito antes.
    INSERT INTO public.orders_visits (id, o_id, ov_started_at, ov_ended_at, is_deleted, is_canceled)
    VALUES (b + 81, b + 8, '2001-07-05 08:00', '2001-07-05 09:00', false, false);
    INSERT INTO public.orders_visits_assets (id, ov_id, o_id, asset_id, total_value, is_deleted)
    VALUES (b + 81, b + 81, b + 8, b + 1, 9, false);
    PERFORM pg_temp.os(b + 13, b + 1, c_corr, b + 1, '2001-07-10 08:00', 3);
    PERFORM pg_temp.os(b + 14, b + 1, c_corr, b + 4, '2000-01-10 08:00', 3);
    INSERT INTO public.assets_alerts (id, asset_id, o_id, description, is_done, is_deleted, created_at) VALUES
        (b + 1, b + 1, NULL, 'Aberto', false, false, '2001-06-01'),
        (b + 2, b + 1, NULL, 'Resolvido', true, false, '2001-06-01'),
        (b + 3, b + 3, b + 4, 'Do contrato B', false, false, '2001-06-01'),
        (b + 4, b + 4, NULL, 'Sem visita no período', false, false, '2001-06-02');

    -- Sem a permissão, mesmo sendo gestor do contrato.
    PERFORM pg_temp.entra(u_sem);
    PERFORM pg_temp.recusa('SELECT public.fn_assets_management(''2001-06-01'', ''2001-06-30'')', 'Sem permissão para ver a Gestão de Ativos.');
    PERFORM pg_temp.recusa('SELECT public.fn_assets_management_orders(''2001-06-01'', ''2001-06-30'', NULL, ''all'', NULL)', 'Sem permissão para ver a Gestão de Ativos.');

    -- Com a permissão e sem contrato: nada.
    PERFORM pg_temp.entra(u_fora);
    r := public.fn_assets_management('2001-06-01', '2001-06-30');
    PERFORM pg_temp.confere(r->'failures' = '[]' AND r->'costs' = '[]' AND r->'alerts' = '[]'
        AND (r->>'previousCost')::numeric = 0 AND (r->>'ordersWithoutCause')::int = 0, 'sem contrato deveria vir vazio: ' || r::text);

    -- Gestor do contrato A, com o papel authenticated (a RLS também vale).
    PERFORM pg_temp.entra(u_ger);
    SET LOCAL ROLE authenticated;
    r := public.fn_assets_management('2001-06-01', '2001-06-30');
    o := public.fn_assets_management_orders('2001-06-01', '2001-06-30', NULL, 'all', NULL);
    RESET ROLE;
    PERFORM pg_temp.confere((SELECT array_agg((x->>'orderId')::bigint - b ORDER BY (x->>'orderId')::bigint) FROM jsonb_array_elements(r->'failures') x) = ARRAY[1, 8, 10, 13]::bigint[], 'falhas do contrato A, até hoje: ' || (r->'failures')::text);
    PERFORM pg_temp.confere(EXISTS (SELECT 1 FROM jsonb_array_elements(r->'failures') x
        WHERE (x->>'orderId')::bigint = b + 1 AND (x->>'startedAt')::timestamp = '2001-06-01 08:00' AND (x->>'endedAt')::timestamp = '2001-06-03 10:00'
          AND (x->>'cost')::numeric = 30 AND x->>'kind' = 'corrective' AND x->>'providerName' = 'Prestadora teste'), 'duas visitas viram uma falha');
    PERFORM pg_temp.confere((SELECT (x->>'cost')::numeric = 0 FROM jsonb_array_elements(r->'failures') x WHERE (x->>'orderId')::bigint = b + 8), 'custo rejeitado e visita fora do período deveriam somar 0');
    PERFORM pg_temp.confere((SELECT (x->>'endedAt')::timestamp = '2001-07-05 09:00' FROM jsonb_array_elements(r->'failures') x WHERE (x->>'orderId')::bigint = b + 8), 'término da OS que passou do período');
    PERFORM pg_temp.confere((SELECT (x->>'cost')::numeric = 0 FROM jsonb_array_elements(r->'failures') x WHERE (x->>'orderId')::bigint = b + 13), 'falha posterior não soma custo no período');
    PERFORM pg_temp.confere(pg_temp.soma(r->'costs') = 156, 'custo do período: ' || pg_temp.soma(r->'costs'));
    PERFORM pg_temp.confere(EXISTS (SELECT 1 FROM jsonb_array_elements(r->'costs') x
        WHERE (x->>'assetId')::bigint = b + 2 AND (x->>'isEquipment')::boolean = false AND (x->>'cost')::numeric = 80), 'Diversos separado');
    PERFORM pg_temp.confere((r->>'previousCost')::numeric = 7, 'custo do período anterior');
    PERFORM pg_temp.confere((r->>'ordersWithoutCause')::int = 1, 'OS sem causa');
    PERFORM pg_temp.confere((SELECT array_agg(x->>'description' ORDER BY (x->>'id')::bigint) FROM jsonb_array_elements(r->'alerts') x) = ARRAY['Aberto', 'Sem visita no período'], 'alertas não seguem o período: ' || (r->'alerts')::text);
    PERFORM pg_temp.confere(pg_temp.soma(o->'items') = 156 AND (o->>'total')::int = 6, 'OS que formam o total: ' || o::text);
    PERFORM pg_temp.confere(o->'items'->0->>'orderMask' = 'T' || (b + 12), 'mais recente primeiro');

    -- Pedir o contrato de outro não abre nada; vínculo excluído também não.
    r := public.fn_assets_management('2001-06-01', '2001-06-30', ARRAY[b + 2]);
    PERFORM pg_temp.confere(r->'failures' = '[]' AND r->'costs' = '[]' AND r->'alerts' = '[]', 'gestor viu outro contrato');

    -- Quebras.
    o := public.fn_assets_management_orders('2001-06-01', '2001-06-30', NULL, 'brand', 'MARCA X');
    PERFORM pg_temp.confere(pg_temp.soma(o->'items') = 76, 'quebra por marca: ' || o::text);
    o := public.fn_assets_management_orders('2001-06-01', '2001-06-30', NULL, 'asset', (b + 1)::text);
    PERFORM pg_temp.confere(pg_temp.soma(o->'items') = 76, 'quebra por ativo: ' || o::text);
    o := public.fn_assets_management_orders('2001-06-01', '2001-06-30', NULL, 'unit', (b + 1)::text);
    PERFORM pg_temp.confere(pg_temp.soma(o->'items') = 76, 'quebra por unidade: ' || o::text);
    o := public.fn_assets_management_orders('2001-06-01', '2001-06-30', NULL, 'type', 'BOMBA TESTE');
    PERFORM pg_temp.confere(pg_temp.soma(o->'items') = 76, 'quebra por tipo: ' || o::text);
    o := public.fn_assets_management_orders('2001-06-01', '2001-06-30', NULL, 'equipment', NULL);
    PERFORM pg_temp.confere(pg_temp.soma(o->'items') = 76, 'todos os equipamentos: ' || o::text);
    o := public.fn_assets_management_orders('2001-06-01', '2001-06-30', NULL, 'other', NULL);
    PERFORM pg_temp.confere(pg_temp.soma(o->'items') = 80, 'não equipamento: ' || o::text);
    o := public.fn_assets_management_orders('2001-06-01', '2001-06-30', NULL, 'no_cause', NULL);
    PERFORM pg_temp.confere((o->>'total')::int = 1, 'OS sem causa na quebra: ' || o::text);
    PERFORM pg_temp.recusa('SELECT public.fn_assets_management_orders(''2001-06-01'', ''2001-06-30'', NULL, ''xyz'', NULL)', 'Agrupamento inválido.');

    -- Super admin vê todos, inclusive sem contrato; com filtro, só o contrato pedido.
    PERFORM pg_temp.entra(u_super);
    r := public.fn_assets_management('2001-06-01', '2001-06-30');
    PERFORM pg_temp.confere(pg_temp.soma(r->'costs') >= 636, 'super admin deveria ver todos: ' || pg_temp.soma(r->'costs'));
    PERFORM pg_temp.confere(EXISTS (SELECT 1 FROM jsonb_array_elements(r->'failures') x WHERE (x->>'orderId')::bigint = b + 5), 'super admin sem contrato');
    r := public.fn_assets_management('2001-06-01', '2001-06-30', ARRAY[b + 2]);
    PERFORM pg_temp.confere(pg_temp.soma(r->'costs') = 160 AND jsonb_array_length(r->'alerts') = 1, 'filtro do super admin');

    RAISE NOTICE 'TESTE OK';
END $$;

ROLLBACK;
