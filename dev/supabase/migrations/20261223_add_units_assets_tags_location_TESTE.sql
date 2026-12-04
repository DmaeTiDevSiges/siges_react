-- Teste da 20261223 (rodar DEPOIS de aplicar). NÃO grava nada: tudo é desfeito.
-- Sucesso = aviso "TESTE OK".
BEGIN;
DO $$
DECLARE
    v_id bigint; v_par double precision[]; v_negado boolean;
BEGIN
    SELECT id INTO v_id FROM public.cfg_units_assets_tags ORDER BY id LIMIT 1;
    IF v_id IS NULL THEN RAISE EXCEPTION 'TESTE falhou: nenhuma posição cadastrada'; END IF;

    UPDATE public.cfg_units_assets_tags SET latitude = -29.9, longitude = -51.1 WHERE id = v_id;
    UPDATE public.cfg_units_assets_tags SET latitude = NULL, longitude = NULL WHERE id = v_id;

    FOREACH v_par SLICE 1 IN ARRAY ARRAY[[-29.9, NULL], [91, 0], [0, -181]]::double precision[] LOOP
        v_negado := false;
        BEGIN
            UPDATE public.cfg_units_assets_tags SET latitude = v_par[1], longitude = v_par[2] WHERE id = v_id;
        EXCEPTION WHEN check_violation THEN v_negado := true;
        END;
        IF NOT v_negado THEN RAISE EXCEPTION 'TESTE falhou: aceitou %', v_par; END IF;
    END LOOP;

    RAISE NOTICE 'TESTE OK';
END $$;
ROLLBACK;
