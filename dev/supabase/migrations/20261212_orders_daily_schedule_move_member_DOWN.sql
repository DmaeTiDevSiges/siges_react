-- Reverte 20261212_orders_daily_schedule_move_member.sql
-- Depois deste arquivo, reaplique 20261120_guard_users_team_vehicle_leader.sql (restaura a trava original).
BEGIN;
DROP FUNCTION IF EXISTS public.fn_orders_daily_schedule_move_member(BIGINT, BIGINT);
COMMIT;
NOTIFY pgrst, 'reload schema';
