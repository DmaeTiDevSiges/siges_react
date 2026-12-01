-- Membro em visita em aberto (ov_status_id = 1) é indisponível: não pode ser
-- associado a outra visita em aberto. Só depois de removido da primeira.
-- A trava vale só para NOVOS vínculos (INSERT); os duplicados existentes ficam
-- como estão e são listados pela query de diagnóstico abaixo.

CREATE OR REPLACE FUNCTION public.fc_orders_visits_teams_block_multi_open()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
    v_open boolean;
    v_mask text;
BEGIN
    IF COALESCE(NEW.is_deleted, false) THEN
        RETURN NEW;
    END IF;

    -- Só vale se a visita de destino também está em aberto.
    SELECT (ov.ov_status_id = 1 AND NOT COALESCE(ov.is_deleted, false)
            AND NOT COALESCE(ov.is_canceled, false) AND NOT COALESCE(ov.ov_is_filed, false))
      INTO v_open
      FROM public.orders_visits ov WHERE ov.id = NEW.ov_id;

    IF NOT COALESCE(v_open, false) THEN
        RETURN NEW;
    END IF;

    SELECT ov.ov_mask INTO v_mask
      FROM public.orders_visits_teams t
      JOIN public.orders_visits ov ON ov.id = t.ov_id
     WHERE t.user_id = NEW.user_id
       AND t.ov_id <> NEW.ov_id
       AND COALESCE(t.is_deleted, false) = false
       AND ov.ov_status_id = 1
       AND COALESCE(ov.is_deleted, false) = false
       AND COALESCE(ov.is_canceled, false) = false
       AND COALESCE(ov.ov_is_filed, false) = false
     LIMIT 1;

    IF v_mask IS NOT NULL THEN
        RAISE EXCEPTION 'Usuário indisponível: já está na visita em aberto %. Remova-o dela antes de associá-lo a esta.', v_mask
            USING ERRCODE = 'P0001';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_visits_teams_block_multi_open ON public.orders_visits_teams;
CREATE TRIGGER trg_orders_visits_teams_block_multi_open
    BEFORE INSERT ON public.orders_visits_teams
    FOR EACH ROW EXECUTE FUNCTION public.fc_orders_visits_teams_block_multi_open();

-- ---------------------------------------------------------------------------
-- DIAGNÓSTICO (somente leitura): membros em mais de uma visita em aberto.
-- ---------------------------------------------------------------------------
-- SELECT u.id, u.name_short, count(*) AS visitas_abertas,
--        string_agg(ov.ov_mask, ', ' ORDER BY ov.ov_mask) AS visitas
--   FROM public.orders_visits_teams t
--   JOIN public.orders_visits ov ON ov.id = t.ov_id
--   JOIN public.users u ON u.id = t.user_id
--  WHERE COALESCE(t.is_deleted, false) = false
--    AND ov.ov_status_id = 1
--    AND COALESCE(ov.is_deleted, false) = false
--    AND COALESCE(ov.is_canceled, false) = false
--    AND COALESCE(ov.ov_is_filed, false) = false
--  GROUP BY u.id, u.name_short
-- HAVING count(*) > 1
--  ORDER BY visitas_abertas DESC, u.name_short;
