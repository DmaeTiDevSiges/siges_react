-- Teste da 20261295 (rodar DEPOIS de aplicar). NÃO grava nada: tudo é desfeito.
-- Sucesso = aviso "TESTE OK". Usa um relatório e dois ativos reais, alterados só
-- dentro da transação.
BEGIN;

DO $$
DECLARE
    v_uuid uuid; v_ova bigint; v_ov bigint; v_old bigint; v_new bigint; v_status bigint;
    v_materials numeric; r jsonb; o record; w record; n record; w0 record; v_err text;
BEGIN
    SELECT uuid INTO v_uuid FROM public.users WHERE uuid IS NOT NULL ORDER BY id LIMIT 1;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uuid, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', v_uuid::text, true);

    SELECT x.id, x.ov_id, x.asset_id INTO v_ova, v_ov, v_old
      FROM public.orders_visits_assets x
      JOIN public.orders_visits ov ON ov.id = x.ov_id
     WHERE NOT COALESCE(x.is_deleted, false) AND NOT COALESCE(x.is_filed, false)
       AND NOT COALESCE(ov.ov_is_filed, false)
     ORDER BY (SELECT count(*) FROM public.orders_visits_assets_materials m
                WHERE m.ova_id = x.id AND NOT COALESCE(m.is_deleted, false)) DESC, x.id DESC LIMIT 1;
    SELECT a.id INTO v_new FROM public.assets a
     WHERE NOT COALESCE(a.is_deleted, false)
       AND NOT EXISTS (SELECT 1 FROM public.orders_visits_assets x WHERE x.ov_id = v_ov AND x.asset_id = a.id)
     ORDER BY a.id LIMIT 1;
    IF v_ova IS NULL OR v_new IS NULL THEN RAISE EXCEPTION 'TESTE sem dados: falta relatório ou ativo.'; END IF;

    -- Relatório aprovado que só mudou a situação do ativo errado.
    SELECT * INTO w0 FROM public.assets WHERE id = v_old;
    SELECT s.id INTO v_status FROM public.cfg_assets_statuses s
     WHERE s.id IS DISTINCT FROM w0.status_id ORDER BY s.id LIMIT 1;
    UPDATE public.assets SET status_at = '2000-01-01' WHERE id = v_new;
    UPDATE public.orders_visits_assets
       SET processing_id = 5, approved_at = now(), is_moved = true, maintenance_plan_id = NULL,
           before_unit_id = w0.unit_id, after_unit_id = w0.unit_id,
           before_unit_asset_tag_id = w0.unit_asset_tag_id, after_unit_asset_tag_id = w0.unit_asset_tag_id,
           before_tag_id = w0.tag_id, after_tag_id = w0.tag_id,
           before_tag_sub_id = w0.tag_sub_id, after_tag_sub_id = w0.tag_sub_id,
           before_tag_sub_location_id = w0.tag_sub_location_id, after_tag_sub_location_id = w0.tag_sub_location_id,
           before_client_id = w0.client_id, after_client_id = w0.client_id,
           before_location = w0.location, after_location = w0.location,
           before_priority_id = w0.priority_id, after_priority_id = w0.priority_id,
           before_status_id = w0.status_id, before_status_at = w0.status_at,
           after_status_id = v_status, after_status_at = '2026-12-01'
     WHERE id = v_ova;
    UPDATE public.assets SET status_id = v_status, status_at = '2026-12-01' WHERE id = v_old;
    SELECT COALESCE(sum(value_total), 0) INTO v_materials FROM public.orders_visits_assets_materials
     WHERE ov_id = v_ov AND asset_id = v_old AND is_deleted = false;

    -- Prévia não grava.
    r := public.fn_order_visit_asset_swap(v_ova, v_new, false);
    IF (SELECT asset_id FROM public.orders_visits_assets WHERE id = v_ova) <> v_old THEN
        RAISE EXCEPTION 'TESTE falhou: a prévia gravou.';
    END IF;

    r := public.fn_order_visit_asset_swap(v_ova, v_new, true);
    SELECT * INTO o FROM public.orders_visits_assets WHERE id = v_ova;
    SELECT * INTO w FROM public.assets WHERE id = v_old;
    SELECT * INTO n FROM public.assets WHERE id = v_new;
    IF o.asset_id <> v_new OR o.after_status_id <> v_status THEN RAISE EXCEPTION 'TESTE falhou: relatório. %', r; END IF;
    IF w.status_id IS DISTINCT FROM w0.status_id OR w.status_at IS DISTINCT FROM w0.status_at THEN
        RAISE EXCEPTION 'TESTE falhou: o ativo errado não voltou. %', r;
    END IF;
    IF n.status_id <> v_status THEN RAISE EXCEPTION 'TESTE falhou: o ativo certo não recebeu a situação. %', r; END IF;
    IF EXISTS (SELECT 1 FROM public.orders_visits_assets_materials WHERE ov_id = v_ov AND asset_id = v_old) THEN
        RAISE EXCEPTION 'TESTE falhou: material ficou no ativo errado.';
    END IF;
    IF v_materials > 0 AND o.materials_value IS DISTINCT FROM v_materials THEN
        RAISE EXCEPTION 'TESTE falhou: total de materiais % (esperado %).', o.materials_value, v_materials;
    END IF;

    -- Visita arquivada é recusada.
    UPDATE public.orders_visits SET ov_is_filed = true WHERE id = v_ov;
    BEGIN
        PERFORM public.fn_order_visit_asset_swap(v_ova, v_old, true);
    EXCEPTION WHEN raise_exception THEN v_err := SQLERRM;
    END;
    IF v_err IS NULL OR position('arquivada' in v_err) = 0 THEN
        RAISE EXCEPTION 'TESTE falhou: visita arquivada deveria ser recusada (veio: %).', v_err;
    END IF;

    RAISE NOTICE 'TESTE OK';
END $$;

ROLLBACK;
