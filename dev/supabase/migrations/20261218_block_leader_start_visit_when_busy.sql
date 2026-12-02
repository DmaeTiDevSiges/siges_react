-- Líder ocupado (já em visita em aberto) não pode iniciar outra visita.
--
-- flow_order_visit_create_v2/v3 não validavam isso; só o trigger de equipe
-- (20261201_block_member_in_multiple_open_visits) barrava por tabela, com mensagem
-- de "remova-o dela". Esta trava fica direto em orders_visits (BEFORE INSERT), então
-- vale para v2, v3 e qualquer outro caminho, sem reescrever as funções.
--
-- Ocupado = o líder está na equipe de OUTRA visita em aberto (ov_status_id = 1, não
-- excluída/cancelada/arquivada) OU users.ov_id_in_progress aponta para uma visita
-- em aberto.
-- Visita vinda da fila offline (offline_uuid preenchido) levanta SG409, para o app
-- tratar como conflito ("Recusada") em vez de erro. Idempotente. Só vale para INSERT.
-- Reverter: 20261218_block_leader_start_visit_when_busy_DOWN.sql

CREATE OR REPLACE FUNCTION public.fc_orders_visits_block_busy_leader()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
    v_mask text;
BEGIN
    IF NEW.ov_team_leader_id IS NULL
       OR COALESCE(NEW.ov_status_id, 1) <> 1
       OR COALESCE(NEW.is_deleted, false)
       OR COALESCE(NEW.is_canceled, false)
       OR COALESCE(NEW.ov_is_filed, false) THEN
        RETURN NEW;
    END IF;

    SELECT ov.ov_mask INTO v_mask
      FROM public.orders_visits ov
     WHERE ov.ov_status_id = 1
       AND COALESCE(ov.is_deleted, false) = false
       AND COALESCE(ov.is_canceled, false) = false
       AND COALESCE(ov.ov_is_filed, false) = false
       AND (
            ov.id = (SELECT NULLIF(u.ov_id_in_progress, 0) FROM public.users u WHERE u.id = NEW.ov_team_leader_id)
            OR EXISTS (
                SELECT 1 FROM public.orders_visits_teams t
                 WHERE t.ov_id = ov.id
                   AND t.user_id = NEW.ov_team_leader_id
                   AND COALESCE(t.is_deleted, false) = false
            )
       )
     LIMIT 1;

    IF v_mask IS NOT NULL THEN
        RAISE EXCEPTION 'Líder ocupado: já está na visita em aberto %. Conclua ou saia dela antes de iniciar outra.', v_mask
            USING ERRCODE = CASE WHEN NEW.offline_uuid IS NOT NULL THEN 'SG409' ELSE 'P0001' END;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_visits_block_busy_leader ON public.orders_visits;
CREATE TRIGGER trg_orders_visits_block_busy_leader
    BEFORE INSERT ON public.orders_visits
    FOR EACH ROW EXECUTE FUNCTION public.fc_orders_visits_block_busy_leader();

-- DIAGNÓSTICO (somente leitura): líderes que já estariam barrados agora.
-- SELECT u.id, u.name_short, ov.ov_mask
--   FROM public.users u
--   JOIN public.orders_visits ov ON ov.id = NULLIF(u.ov_id_in_progress, 0)
--  WHERE ov.ov_status_id = 1 AND COALESCE(ov.is_deleted,false) = false
--    AND COALESCE(ov.is_canceled,false) = false AND COALESCE(ov.ov_is_filed,false) = false;
