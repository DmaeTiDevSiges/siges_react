-- ==============================================================================
-- Migration: 20261212_orders_daily_schedule_move_member.sql
-- Programação Diária: arrastar um membro de uma equipe para outra (EMPRÉSTIMO).
--
-- Regras:
--   Quem pode  — quem tem acesso à página (can_view de 'orders_daily_schedule').
--   O que muda — users.team_id; team_id_previous guarda a equipe de CASA (mesma regra
--                de addUserToTeam): voltar para casa apaga a origem.
--   Recusa     — líder de equipe, usuário inativo, quem está com visita em andamento
--                (vale também para admin) e equipe de destino de outro departamento
--                (exceto a própria equipe de casa).
--
-- A trava da 20261120 continua valendo para gravações diretas: só passa quem vem desta
-- função, que marca a transação com app.team_loan (a API não expõe set_config).
--
-- Depende de 20261110 e 20261120. Aplicar manualmente no SQL Editor. Idempotente.
-- Reverter: 20261212_orders_daily_schedule_move_member_DOWN.sql
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fn_guard_users_team_vehicle_leader()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_is_admin  BOOLEAN;
    v_is_leader BOOLEAN;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN NEW;  -- SQL Editor / service_role / jobs
    END IF;

    SELECT COALESCE(u.is_admin, false) OR COALESCE(u.is_admin_super, false),
           COALESCE(u.is_team_leader, false)
      INTO v_is_admin, v_is_leader
      FROM public.users u
     WHERE u.uuid = auth.uid()
     LIMIT 1;

    -- Vale para TODOS os usuários logados, inclusive admin.
    IF TG_OP = 'UPDATE' AND NEW.team_id IS NULL AND OLD.team_id IS NOT NULL THEN
        RAISE EXCEPTION 'Todo usuário precisa estar em uma equipe. Transfira-o para outra equipe em vez de removê-lo.'
            USING ERRCODE = '23514';
    END IF;

    IF COALESCE(v_is_admin, false) THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        -- Cadastro feito por não admin nunca nasce líder.
        NEW.is_team_leader := false;
        RETURN NEW;
    END IF;

    IF NEW.is_team_leader IS DISTINCT FROM OLD.is_team_leader THEN
        RAISE EXCEPTION 'Somente administrador pode definir líder de equipe.'
            USING ERRCODE = '42501';
    END IF;

    IF (NEW.team_id IS DISTINCT FROM OLD.team_id
        OR NEW.vehicle_id IS DISTINCT FROM OLD.vehicle_id)
       AND NOT COALESCE(v_is_leader, false)
       -- Empréstimo pela Programação Diária (20261212): só a equipe, nunca o veículo.
       AND NOT (COALESCE(current_setting('app.team_loan', true), '') = 'on'
                AND NEW.vehicle_id IS NOT DISTINCT FROM OLD.vehicle_id) THEN
        RAISE EXCEPTION 'Somente líder de equipe ou administrador pode alterar equipe ou veículo.'
            USING ERRCODE = '42501';
    END IF;

    IF NEW.team_id IS DISTINCT FROM OLD.team_id THEN
        IF COALESCE(OLD.is_ov_in_progress, false) OR COALESCE(OLD.ov_id_in_progress, 0) > 0 THEN
            RAISE EXCEPTION 'Não é possível mudar a equipe de quem está com uma visita em andamento.'
                USING ERRCODE = '23514';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_guard_users_team_vehicle_leader() FROM PUBLIC, anon;

CREATE OR REPLACE FUNCTION public.fn_orders_daily_schedule_move_member(
    p_user_id BIGINT,
    p_team_id BIGINT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user      public.users%ROWTYPE;
    v_home      BIGINT;
    v_from_dept BIGINT;
    v_to_dept   BIGINT;
BEGIN
    IF NOT public.fc_has_route_permission('orders_daily_schedule', 'view') THEN
        RAISE EXCEPTION 'Sem permissão para mover membros entre equipes.' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_user FROM public.users WHERE id = p_user_id FOR UPDATE;
    IF NOT FOUND OR v_user.status_id IS DISTINCT FROM 2 THEN
        RAISE EXCEPTION 'Usuário não encontrado ou inativo.' USING ERRCODE = '22023';
    END IF;
    IF COALESCE(v_user.is_team_leader, false) THEN
        RAISE EXCEPTION 'Líder de equipe não pode ser movido por aqui.' USING ERRCODE = '22023';
    END IF;
    IF v_user.team_id = p_team_id THEN
        RETURN;
    END IF;
    IF COALESCE(v_user.is_ov_in_progress, false) OR COALESCE(v_user.ov_id_in_progress, 0) > 0 THEN
        RAISE EXCEPTION 'O membro está com uma visita em andamento.' USING ERRCODE = '23514';
    END IF;

    SELECT t.department_id INTO v_to_dept FROM public.cfg_teams t WHERE t.id = p_team_id AND t.is_available;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Equipe de destino não encontrada ou inativa.' USING ERRCODE = '22023';
    END IF;
    SELECT t.department_id INTO v_from_dept FROM public.cfg_teams t WHERE t.id = v_user.team_id;

    v_home := COALESCE(v_user.team_id_previous, v_user.team_id);
    IF p_team_id IS DISTINCT FROM v_home AND v_to_dept IS DISTINCT FROM v_from_dept THEN
        RAISE EXCEPTION 'A equipe de destino é de outro departamento.' USING ERRCODE = '22023';
    END IF;

    PERFORM set_config('app.team_loan', 'on', true);
    UPDATE public.users
       SET team_id = p_team_id,
           team_id_previous = NULLIF(v_home, p_team_id)
     WHERE id = p_user_id;
    PERFORM set_config('app.team_loan', 'off', true);
END;
$$;

REVOKE ALL ON FUNCTION public.fn_orders_daily_schedule_move_member(BIGINT, BIGINT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_orders_daily_schedule_move_member(BIGINT, BIGINT) TO authenticated, service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
