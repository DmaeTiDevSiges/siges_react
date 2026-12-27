-- Reverte 20261289_leader_position_alerts.sql.
-- ANTES: desative o fluxo SigesLeaderPositionAlert no n8n.
-- ATENÇÃO: o histórico destes avisos é perdido.
BEGIN;
DROP FUNCTION IF EXISTS public.fn_leader_position_alerts_run(bigint, timestamp);
DROP FUNCTION IF EXISTS public.fn_leader_position_alerts_preview(timestamp);
DROP TABLE IF EXISTS public.leader_position_alerts;
COMMIT;
NOTIFY pgrst, 'reload schema';
