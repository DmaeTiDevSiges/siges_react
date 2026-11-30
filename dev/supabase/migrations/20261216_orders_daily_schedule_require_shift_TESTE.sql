-- ==============================================================================
-- Conferência de 20261216 (rodar depois de aplicar). Nada é gravado: termina em ROLLBACK.
-- Cada bloco avisa "OK" ou "FALHOU" na aba de mensagens.
-- Precisa existir ao menos uma OS programada em equipe avaliável com turno no dia.
-- Os casos 4 e 5 (gravação da programação) exigem usuário logado: conferir pela tela:
--   4. salvar o dia com OS que já estava em equipe sem turno  -> grava;
--   5. colocar OS nova em equipe sem turno                    -> recusa.
-- ==============================================================================
BEGIN;

DO $$
DECLARE
    v_team BIGINT;
    v_date DATE;
BEGIN
    SELECT i.team_id, s.schedule_date INTO v_team, v_date
      FROM public.orders_daily_schedules_items i
      JOIN public.orders_daily_schedules s ON s.id = i.schedule_id
      JOIN public.cfg_teams t ON t.id = i.team_id AND t.is_evaluable IS TRUE
     WHERE EXISTS (SELECT 1 FROM public.teams_shifts_calendar c
                    WHERE c.team_id = i.team_id AND c.shift_date = s.schedule_date)
     LIMIT 1;
    IF v_team IS NULL THEN
        RAISE EXCEPTION 'Sem dados para o teste: programe uma OS em equipe com turno.';
    END IF;

    INSERT INTO public.teams_shifts_calendar (team_id, shift_date, shift_type)
    VALUES (v_team, v_date, 'TN'), (v_team, v_date, 'TE')
    ON CONFLICT (team_id, shift_date, shift_type) DO NOTHING;
    SET CONSTRAINTS ALL IMMEDIATE;
    SET CONSTRAINTS ALL DEFERRED;

    -- 1. Remover um de dois turnos passa.
    DELETE FROM public.teams_shifts_calendar
     WHERE team_id = v_team AND shift_date = v_date AND shift_type = 'TE';
    SET CONSTRAINTS ALL IMMEDIATE;
    SET CONSTRAINTS ALL DEFERRED;
    RAISE NOTICE 'OK 1: removeu um de dois turnos';

    -- 2. Apagar e regravar na mesma transação passa.
    DELETE FROM public.teams_shifts_calendar WHERE team_id = v_team AND shift_date = v_date;
    INSERT INTO public.teams_shifts_calendar (team_id, shift_date, shift_type)
    VALUES (v_team, v_date, 'TN');
    SET CONSTRAINTS ALL IMMEDIATE;
    SET CONSTRAINTS ALL DEFERRED;
    RAISE NOTICE 'OK 2: regravação sem falso erro';

    -- 3. Remover o último turno falha.
    BEGIN
        DELETE FROM public.teams_shifts_calendar WHERE team_id = v_team AND shift_date = v_date;
        SET CONSTRAINTS ALL IMMEDIATE;
        RAISE NOTICE 'FALHOU 3: removeu o último turno de equipe com OS';
    EXCEPTION WHEN raise_exception THEN
        RAISE NOTICE 'OK 3: %', SQLERRM;
    END;
END;
$$;

ROLLBACK;
