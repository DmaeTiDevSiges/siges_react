-- Teste da 20261318 (rode depois dela). NÃO grava nada: tudo é desfeito. Sucesso = nenhum erro.
-- Rode o arquivo INTEIRO de uma vez: um trecho sem o BEGIN gravaria dados reais.
-- Precisa de uma visita em rascunho, com líder.
BEGIN;

-- p_blocked = true: o comando precisa ser barrado pela trava; false: precisa passar.
CREATE FUNCTION pg_temp.try(p_case text, p_blocked boolean, p_sql text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_msg text;
BEGIN
    BEGIN EXECUTE p_sql; EXCEPTION WHEN OTHERS THEN v_msg := SQLERRM; END;
    IF p_blocked AND v_msg IS NULL THEN
        RAISE EXCEPTION 'TESTE falhou: % (deveria ser barrado)', p_case;
    ELSIF p_blocked AND v_msg NOT LIKE 'A visita precisa ser reportada antes%' THEN
        RAISE EXCEPTION 'TESTE falhou: % (outro erro: %)', p_case, v_msg;
    ELSIF NOT p_blocked AND v_msg IS NOT NULL THEN
        RAISE EXCEPTION 'TESTE falhou: % (deveria passar: %)', p_case, v_msg;
    END IF;
END $$;

DO $$
DECLARE
    v_id bigint; v_leader bigint; v_order bigint; v_old bigint; v_stage int;
    v_upd text;
BEGIN
    SELECT id, ov_team_leader_id, o_id INTO v_id, v_leader, v_order
      FROM public.orders_visits
     WHERE ov_processing_id = 1 AND ov_team_leader_id IS NOT NULL AND o_id IS NOT NULL
       AND NOT COALESCE(is_deleted, false)
     ORDER BY id DESC LIMIT 1;
    IF v_id IS NULL THEN RAISE EXCEPTION 'TESTE incompleto: precisa de uma visita em rascunho com líder.'; END IF;

    v_upd := 'UPDATE public.orders_visits SET %s WHERE id = ' || v_id;
    PERFORM pg_temp.try('rascunho sem relato', false, format(v_upd, 'ov_reported_at = NULL, ov_reported_user_id = NULL'));

    FOREACH v_stage IN ARRAY ARRAY[2, 3, 5] LOOP
        PERFORM pg_temp.try('rascunho para ' || v_stage, true, format(v_upd, 'ov_processing_id = ' || v_stage));
    END LOOP;
    PERFORM pg_temp.try('só a data', true, format(v_upd, 'ov_processing_id = 2, ov_reported_at = now()'));
    PERFORM pg_temp.try('só o autor', true, format(v_upd, 'ov_processing_id = 2, ov_reported_user_id = ' || v_leader));
    PERFORM pg_temp.try('criar já reportada', true,
        format('INSERT INTO public.orders_visits (o_id, ov_status_id, ov_processing_id) VALUES (%s, 2, 2)', v_order));

    PERFORM pg_temp.try('reportar como o app', false,
        format(v_upd, 'ov_processing_id = 2, ov_reported_at = timezone(''America/Sao_Paulo'', now()), ov_reported_user_id = ' || v_leader));
    PERFORM pg_temp.try('apagar a data', true, format(v_upd, 'ov_reported_at = NULL'));
    PERFORM pg_temp.try('apagar o autor', true, format(v_upd, 'ov_reported_user_id = NULL'));
    PERFORM pg_temp.try('revisar', false, format(v_upd, 'ov_processing_id = 3'));
    PERFORM pg_temp.try('rejeitar', false, format(v_upd, 'ov_processing_id = 4'));
    PERFORM pg_temp.try('reportar de novo', false, format(v_upd, 'ov_processing_id = 2'));
    PERFORM pg_temp.try('aprovar', false, format(v_upd, 'ov_processing_id = 5'));

    -- Visita antiga sem relato (se houver) não fica presa.
    SELECT id INTO v_old FROM public.orders_visits
     WHERE ov_processing_id = 2 AND (ov_reported_at IS NULL OR ov_reported_user_id IS NULL) LIMIT 1;
    IF v_old IS NOT NULL THEN
        PERFORM pg_temp.try('antiga sem relato segue', false,
            format('UPDATE public.orders_visits SET ov_processing_id = 3 WHERE id = %s', v_old));
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.orders_visits
                    WHERE id = 3327 AND ov_reported_at IS NOT NULL AND ov_reported_user_id IS NOT NULL) THEN
        RAISE EXCEPTION 'TESTE falhou: visita 3327 continua sem relato';
    END IF;
END $$;

ROLLBACK;
