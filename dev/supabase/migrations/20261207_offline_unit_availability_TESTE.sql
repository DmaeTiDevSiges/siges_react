-- ==============================================================================
-- Teste da 20261207 (rodar DEPOIS de aplicar). NÃO grava nada: termina sempre em
-- erro, o que desfaz tudo. Sucesso = a mensagem "TESTE OK".
-- ==============================================================================
DO $$
DECLARE
    n        public.cfg_units_assets_tags%ROWTYPE;
    v_user   bigint;
    v_uuid   uuid := gen_random_uuid();
    v_base   jsonb;
    r1       jsonb;
    r2       jsonb;
    r3       jsonb;
    v_before timestamp;
    v_row    public.assets_available%ROWTYPE;
    v_count  integer;
BEGIN
    -- Um setor sem pai, sem filhos e fora de cascata.
    SELECT c.* INTO n
    FROM public.cfg_units_assets_tags c
    WHERE c.is_deleted = FALSE AND c.is_active = TRUE
      AND c.parent_id IS NULL AND c.cascade_parent_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM public.cfg_units_assets_tags d WHERE d.parent_id = c.id)
      AND NOT EXISTS (SELECT 1 FROM public.cfg_units_assets_tags_links l WHERE l.parent_id = c.id OR l.unit_asset_tag_id = c.id)
    LIMIT 1;
    IF n.id IS NULL THEN RAISE EXCEPTION 'TESTE: nenhum setor isolado encontrado'; END IF;
    SELECT id INTO v_user FROM public.users ORDER BY id LIMIT 1;

    v_base := jsonb_build_object(
        'p_unit_asset_tag_id', n.id, 'p_is_available', true, 'p_reported_by_id', v_user,
        'p_unit_id', n.unit_id, 'p_asset_tag_id', n.asset_tag_id, 'p_asset_tag_sub_id', n.asset_tag_sub_id,
        'p_comments', 'teste', 'p_is_web', true,
        'p_reported_at', to_char(timezone('America/Sao_Paulo', now()), 'YYYY-MM-DD"T"HH24:MI:SS') || '-03:00');

    -- 1) informe novo, feito sem internet
    r1 := public.assets_available_offline(v_uuid, true, v_base);
    SELECT * INTO v_row FROM public.assets_available WHERE id = (r1->>'id')::bigint;
    IF NOT (r1->>'applied')::boolean OR NOT v_row.is_offline THEN RAISE EXCEPTION 'TESTE falhou (novo): %', r1; END IF;

    -- 2) reenvio: mesmo registro
    r2 := public.assets_available_offline(v_uuid, true, v_base);
    SELECT count(*) INTO v_count FROM public.assets_available WHERE offline_uuid = v_uuid;
    IF r2->>'id' <> r1->>'id' OR v_count <> 1 THEN RAISE EXCEPTION 'TESTE falhou (reenvio): % / %', r2, v_count; END IF;

    -- 3) informe antigo vindo da fila: só histórico
    SELECT last_reported_at INTO v_before FROM public.cfg_units_assets_tags WHERE id = n.id;
    r3 := public.assets_available_offline(
        gen_random_uuid(), true, v_base || jsonb_build_object('p_reported_at', '2000-01-01T00:00:00-03:00'));
    SELECT * INTO v_row FROM public.assets_available WHERE id = (r3->>'id')::bigint;
    IF (r3->>'applied')::boolean OR NOT v_row.is_offline THEN RAISE EXCEPTION 'TESTE falhou (antigo): %', r3; END IF;
    IF (SELECT last_reported_at FROM public.cfg_units_assets_tags WHERE id = n.id) IS DISTINCT FROM v_before THEN
        RAISE EXCEPTION 'TESTE falhou: informe antigo mudou o setor';
    END IF;

    -- 4) com internet o informe é aplicado (mesmo com o relógio atrasado) e sem a marca
    r3 := public.assets_available_offline(
        gen_random_uuid(), false, v_base || jsonb_build_object('p_reported_at', '2000-01-01T00:00:00-03:00'));
    SELECT * INTO v_row FROM public.assets_available WHERE id = (r3->>'id')::bigint;
    IF NOT (r3->>'applied')::boolean OR v_row.is_offline THEN RAISE EXCEPTION 'TESTE falhou (com internet): %', r3; END IF;

    RAISE EXCEPTION 'TESTE 2 OK (setor %): nada foi gravado', n.id;
END $$;
