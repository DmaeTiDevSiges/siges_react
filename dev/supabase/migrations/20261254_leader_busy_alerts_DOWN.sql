-- Reverte 20261254_leader_busy_alerts.sql.
-- ANTES: desative o fluxo SigesLeaderBusyAlert no n8n e volte o app para uma versão
-- sem o dia de referência; senão, salvar o perfil dá erro.
-- ATENÇÃO: os dias de referência cadastrados e o histórico de avisos são perdidos.
BEGIN;
DROP FUNCTION IF EXISTS public.fn_leader_busy_alerts_run(timestamp, bigint);
DROP FUNCTION IF EXISTS public.fn_leader_busy_alerts_preview();
DROP FUNCTION IF EXISTS public.fn_leader_shift_due(timestamp, time, time, date);
DROP TABLE IF EXISTS public.leader_busy_alerts;
ALTER TABLE public.users DROP COLUMN IF EXISTS shift_reference_date;
COMMIT;
NOTIFY pgrst, 'reload schema';
