-- Teste da 20261286 (rodar DEPOIS de aplicar). NÃO grava nada: tudo é desfeito.
-- Sucesso = aviso "TESTE OK". (Sequências podem avançar; é inofensivo.)
-- Cria um setor e ativos próprios em uma unidade real, só dentro da transação.
BEGIN;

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
-- Um dia de um ativo no resultado da função.
CREATE FUNCTION pg_temp.dia(p_sys bigint, p_tag bigint, p_node bigint, p_day date) RETURNS jsonb LANGUAGE sql AS $$
    SELECT d FROM jsonb_array_elements(public.fn_units_assets_tags_daily_availability(p_sys, p_tag, p_day)) n,
                  jsonb_array_elements(n->'days') d
     WHERE (n->>'id')::bigint = p_node AND d->>'day' = p_day::text $$;

DO $$
DECLARE
    v_super uuid; v_comum record; v_unit bigint; v_sys bigint; v_tag bigint;
    v_sub1 bigint; v_sub2 bigint; v_a bigint; v_b bigint; v_c bigint; d jsonb; v_res jsonb;
    v_hoje date := timezone('America/Sao_Paulo', now())::date;
BEGIN
    SELECT uuid INTO v_super FROM public.users WHERE is_admin_super AND uuid IS NOT NULL ORDER BY id LIMIT 1;
    SELECT uuid, profile_id INTO v_comum FROM public.users
     WHERE NOT COALESCE(is_admin_super, false) AND uuid IS NOT NULL AND profile_id IS NOT NULL ORDER BY id LIMIT 1;
    SELECT id, system_parent_id INTO v_unit, v_sys FROM public.units
     WHERE status_id = 3 AND is_deleted IS NOT TRUE AND system_parent_id IS NOT NULL ORDER BY id LIMIT 1;
    SELECT min(id), max(id) INTO v_sub1, v_sub2 FROM public.cfg_assets_tags_subs;
    IF v_super IS NULL OR v_comum.uuid IS NULL OR v_unit IS NULL OR v_sub1 IS NOT DISTINCT FROM v_sub2 THEN
        RAISE EXCEPTION 'TESTE falhou: precisa de super admin, usuário comum, unidade ativa e duas posições';
    END IF;
    PERFORM pg_temp.entra(v_super);

    -- cfg_assets_tags não gera o id sozinha no banco real.
    INSERT INTO public.cfg_assets_tags (id, description)
    SELECT COALESCE(max(id), 0) + 1, 'Setor teste histórico' FROM public.cfg_assets_tags RETURNING id INTO v_tag;
    INSERT INTO public.cfg_units_assets_tags (unit_id, asset_tag_id, asset_tag_sub_id, last_created_at, asset_available_rate)
    VALUES (v_unit, v_tag, v_sub1, now(), 0.5) RETURNING id INTO v_a;
    INSERT INTO public.cfg_units_assets_tags (unit_id, asset_tag_id, asset_tag_sub_id, last_created_at, asset_available_rate)
    VALUES (v_unit, v_tag, v_sub2, now(), 0.5) RETURNING id INTO v_b;

    INSERT INTO public.assets_available (unit_asset_tag_id, unit_id, asset_tag_id, asset_tag_sub_id, is_available, comments, created_at, reported_at) VALUES
        (v_a, v_unit, v_tag, v_sub1, true,  'ok',      now(), '2026-11-02 08:00'),
        (v_a, v_unit, v_tag, v_sub1, false, 'parou',   now(), '2026-11-04 09:00'),
        (v_a, v_unit, v_tag, v_sub1, false, 'segue',   now(), '2026-11-05 10:00'),
        -- mesmo horário: vale o gravado por último
        (v_a, v_unit, v_tag, v_sub1, false, 'empate1', now(), '2026-11-08 10:00'),
        (v_a, v_unit, v_tag, v_sub1, true,  'empate2', now(), '2026-11-08 10:00'),
        -- informe antigo, sem vínculo com o ativo
        (NULL, v_unit, v_tag, v_sub2, false, 'antigo', now(), '2026-10-20 10:00');

    -- Situação de cada dia
    d := pg_temp.dia(v_sys, v_tag, v_a, '2026-11-01');
    PERFORM pg_temp.confere(d IS NOT NULL AND d->>'is_available' IS NULL AND d->>'reported_at' IS NULL, 'antes do primeiro informe deveria ser sem dados');
    d := pg_temp.dia(v_sys, v_tag, v_a, '2026-11-03');
    PERFORM pg_temp.confere((d->>'is_available')::boolean AND d->>'reported_at' LIKE '2026-11-02%' AND d->>'since' IS NULL, 'dia sem informe deveria repetir a situação');
    d := pg_temp.dia(v_sys, v_tag, v_a, '2026-11-06');
    PERFORM pg_temp.confere(NOT (d->>'is_available')::boolean AND d->>'since' LIKE '2026-11-04%' AND d->>'comments' = 'segue', 'parada: situação, início ou observação errados');
    d := pg_temp.dia(v_sys, v_tag, v_a, '2026-11-08');
    PERFORM pg_temp.confere((d->>'is_available')::boolean AND d->>'comments' = 'empate2', 'empate de horário deveria valer o último gravado');
    d := pg_temp.dia(v_sys, v_tag, v_b, '2026-11-01');
    PERFORM pg_temp.confere(NOT (d->>'is_available')::boolean AND d->>'since' LIKE '2026-10-20%', 'informe sem vínculo não foi encontrado');
    SELECT public.fn_units_assets_tags_daily_availability(v_sys, v_tag, '2026-11-15') INTO v_res;
    PERFORM pg_temp.confere(jsonb_array_length(v_res) = 2 AND jsonb_array_length(v_res->0->'days') = 30, 'novembro deveria ter 2 ativos com 30 dias');

    -- Parada iniciada antes do mês, com vários informes: o início continua sendo o primeiro
    INSERT INTO public.assets_available (unit_asset_tag_id, unit_id, asset_tag_id, asset_tag_sub_id, is_available, created_at, reported_at) VALUES
        (v_b, v_unit, v_tag, v_sub2, true,  now(), '2026-10-21 10:00'),
        (v_b, v_unit, v_tag, v_sub2, false, now(), '2026-10-22 10:00'),
        (v_b, v_unit, v_tag, v_sub2, false, now(), '2026-10-25 10:00'),
        (v_b, v_unit, v_tag, v_sub2, false, now(), '2026-11-03 10:00'),
        -- pai liberado: a cascata devolve o filho à situação anterior, que era "nunca informado"
        (v_b, v_unit, v_tag, v_sub2, NULL,  now(), '2026-11-06 10:00');
    UPDATE public.assets_available SET processing_id = 3 WHERE unit_asset_tag_id = v_b AND is_available IS NULL;
    PERFORM pg_temp.confere(pg_temp.dia(v_sys, v_tag, v_b, '2026-11-01')->>'since' LIKE '2026-10-22%'
        AND pg_temp.dia(v_sys, v_tag, v_b, '2026-11-04')->>'since' LIKE '2026-10-22%', 'início da parada anterior ao mês');
    d := pg_temp.dia(v_sys, v_tag, v_b, '2026-11-07');
    PERFORM pg_temp.confere(d->>'is_available' IS NULL AND d->>'reported_at' IS NULL AND d->>'since' IS NULL, 'filho restaurado pela cascata deveria voltar a sem dados');

    -- Informe atrasado corrige o passado
    INSERT INTO public.assets_available (unit_asset_tag_id, unit_id, asset_tag_id, asset_tag_sub_id, is_available, created_at, reported_at)
    VALUES (v_a, v_unit, v_tag, v_sub1, false, now(), '2026-11-02 20:00');
    PERFORM pg_temp.confere(NOT (pg_temp.dia(v_sys, v_tag, v_a, '2026-11-03')->>'is_available')::boolean, 'informe atrasado não corrigiu o dia');

    -- Pesos
    UPDATE public.cfg_units_assets_tags SET asset_available_rate = 0.8 WHERE id = v_a;
    UPDATE public.cfg_units_assets_tags SET asset_available_rate = 0.8 WHERE id = v_a;
    PERFORM pg_temp.confere((SELECT count(*) = 2 FROM public.logs_units_assets_tags_rates WHERE unit_asset_tag_id = v_a), 'deveria guardar só as mudanças de peso');
    d := pg_temp.dia(v_sys, v_tag, v_a, '2026-11-10');
    PERFORM pg_temp.confere((d->>'rate')::numeric = 0.5 AND (d->>'is_estimated')::boolean, 'antes da instalação vale o primeiro peso, estimado');
    PERFORM pg_temp.confere((pg_temp.dia(v_sys, v_tag, v_a, v_hoje)->>'rate')::numeric = 0.8, 'hoje deveria usar o peso atual');
    INSERT INTO public.logs_units_assets_tags_rates (unit_asset_tag_id, valid_from, asset_available_rate, is_countable) VALUES (v_a, '2026-11-12 12:00', 0.3, true);
    d := pg_temp.dia(v_sys, v_tag, v_a, '2026-11-12');
    PERFORM pg_temp.confere((d->>'rate')::numeric = 0.3 AND NOT (d->>'is_estimated')::boolean, 'peso vigente no dia');

    -- Exclusão deixa de contar a partir de agora, sem mudar o passado
    UPDATE public.cfg_units_assets_tags SET is_deleted = true WHERE id = v_a;
    PERFORM pg_temp.confere((pg_temp.dia(v_sys, v_tag, v_a, '2026-11-20')->>'is_countable')::boolean
        AND NOT (pg_temp.dia(v_sys, v_tag, v_a, v_hoje)->>'is_countable')::boolean, 'exclusão deveria valer só daqui para frente');

    DELETE FROM public.assets_available WHERE unit_asset_tag_id = v_b;
    PERFORM pg_temp.confere(NOT (pg_temp.dia(v_sys, v_tag, v_b, '2026-11-01')->>'is_available')::boolean, 'antes da repetição, o informe sem vínculo vale');
    -- Chave repetida: informe sem vínculo é ambíguo e não vai para ninguém
    INSERT INTO public.cfg_units_assets_tags (unit_id, asset_tag_id, asset_tag_sub_id, last_created_at, asset_available_rate)
    VALUES (v_unit, v_tag, v_sub2, now(), 0.5) RETURNING id INTO v_c;
    PERFORM pg_temp.confere(pg_temp.dia(v_sys, v_tag, v_b, '2026-11-01')->>'is_available' IS NULL
        AND pg_temp.dia(v_sys, v_tag, v_c, '2026-11-01')->>'is_available' IS NULL, 'informe ambíguo foi atribuído a um ativo');

    -- Mês atual termina hoje; mês futuro não tem dias
    SELECT public.fn_units_assets_tags_daily_availability(v_sys, v_tag, v_hoje) INTO v_res;
    PERFORM pg_temp.confere(v_res->0->'days'->-1->>'day' = v_hoje::text, 'mês atual deveria terminar hoje');
    SELECT public.fn_units_assets_tags_daily_availability(v_sys, v_tag, (v_hoje + interval '2 months')::date) INTO v_res;
    PERFORM pg_temp.confere(NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_res) n WHERE jsonb_array_length(n->'days') > 0), 'mês futuro deveria vir sem dias');

    -- Permissão do painel
    UPDATE public.cfg_profiles_access SET can_view = false
     WHERE profile_id = v_comum.profile_id
       AND route_id IN (SELECT id FROM public.cfg_routes WHERE route_key = 'dashboard_units_assets_tags');
    PERFORM pg_temp.entra(v_comum.uuid);
    PERFORM pg_temp.recusa(format('SELECT public.fn_units_assets_tags_daily_availability(%s, %s, %L)', v_sys, v_tag, '2026-11-01'), 'Sem permissão');

    RAISE NOTICE 'TESTE OK';
END $$;

ROLLBACK;
