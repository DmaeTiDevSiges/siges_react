-- Teste da 20261229. NÃO grava nada: tudo é desfeito. Sucesso = nenhum erro.
BEGIN;
DO $$
DECLARE
    v_livre1 bigint; v_a bigint; v_b bigint; v_ocupado bigint; v_alto bigint; r bigint;
BEGIN
    -- menor número sem material e sem histórico apontando para ele
    SELECT n INTO v_livre1 FROM generate_series(1, (SELECT count(*) + 1000 FROM public.materials)) n
     WHERE NOT EXISTS (SELECT 1 FROM public.materials WHERE id = n)
       AND NOT EXISTS (SELECT 1 FROM public.assets_materials WHERE material_id = n)
       AND NOT EXISTS (SELECT 1 FROM public.orders_visits_assets_materials WHERE material_id = n)
       AND NOT EXISTS (SELECT 1 FROM public.materials_purchases WHERE material_id = n)
       AND NOT EXISTS (SELECT 1 FROM public.users_notifications WHERE material_id = n)
     ORDER BY n LIMIT 1;

    INSERT INTO public.materials (code, description) VALUES ('TST-ID-1', 'Teste id 1') RETURNING id INTO v_a;
    IF v_a <> v_livre1 THEN RAISE EXCEPTION 'TESTE falhou: esperava id %, veio %', v_livre1, v_a; END IF;
    INSERT INTO public.materials (code, description) VALUES ('TST-ID-2', 'Teste id 2') RETURNING id INTO v_b;
    IF v_b <= v_a THEN RAISE EXCEPTION 'TESTE falhou: segundo id % deveria ser maior que %', v_b, v_a; END IF;

    -- id apagado volta a ser usado
    DELETE FROM public.materials WHERE id = v_a;
    INSERT INTO public.materials (code, description) VALUES ('TST-ID-3', 'Teste id 3') RETURNING id INTO r;
    IF r <> v_a THEN RAISE EXCEPTION 'TESTE falhou: não reocupou o id % (veio %)', v_a, r; END IF;

    -- apagado mas com histórico apontando: é pulado
    DELETE FROM public.materials WHERE id = v_a;
    INSERT INTO public.assets_materials (material_id) VALUES (v_a);
    INSERT INTO public.materials (code, description) VALUES ('TST-ID-4', 'Teste id 4') RETURNING id INTO r;
    IF r = v_a THEN RAISE EXCEPTION 'TESTE falhou: reaproveitou id com histórico'; END IF;

    -- id informado e livre é respeitado; ocupado é substituído
    SELECT max(id) + 10 INTO v_alto FROM public.materials;
    INSERT INTO public.materials (id, code, description) VALUES (v_alto, 'TST-ID-5', 'Teste id 5') RETURNING id INTO r;
    IF r <> v_alto THEN RAISE EXCEPTION 'TESTE falhou: id informado trocado'; END IF;
    INSERT INTO public.materials (id, code, description) VALUES (v_alto, 'TST-ID-6', 'Teste id 6') RETURNING id INTO v_ocupado;
    IF v_ocupado = v_alto THEN RAISE EXCEPTION 'TESTE falhou: duplicou id'; END IF;

    -- várias linhas num só comando (importação)
    INSERT INTO public.materials (code, description)
    SELECT 'TST-ID-L' || n, 'Lote ' || n FROM generate_series(1, 20) n;
    IF (SELECT count(DISTINCT id) FROM public.materials WHERE code LIKE 'TST-ID-L%') <> 20 THEN
        RAISE EXCEPTION 'TESTE falhou: importação em lote';
    END IF;
END $$;
ROLLBACK;
