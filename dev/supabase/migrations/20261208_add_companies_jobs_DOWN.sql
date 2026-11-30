-- ==============================================================================
-- Reverte 20261208_add_companies_jobs.sql
-- APAGA os cargos e o histórico de cargos das visitas.
-- Publique antes uma versão do app sem os cargos.
-- ==============================================================================

BEGIN;

DROP TRIGGER IF EXISTS trg_orders_visits_company_jobs ON public.orders_visits;
DROP TRIGGER IF EXISTS trg_orders_visits_teams_company_job ON public.orders_visits_teams;
DROP TRIGGER IF EXISTS trg_users_company_job ON public.users;

DROP FUNCTION IF EXISTS public.fn_orders_visits_company_jobs();
DROP FUNCTION IF EXISTS public.fn_orders_visits_teams_company_job();
DROP FUNCTION IF EXISTS public.fn_guard_users_company_job();
DROP FUNCTION IF EXISTS public.fn_company_job_snapshot(boolean, bigint, bigint, bigint);
DROP FUNCTION IF EXISTS public.fn_user_company_job(bigint);

ALTER TABLE public.orders_visits
    DROP COLUMN IF EXISTS ov_reported_company_job_id,
    DROP COLUMN IF EXISTS ov_revised_company_job_id,
    DROP COLUMN IF EXISTS ov_disapproved_company_job_id,
    DROP COLUMN IF EXISTS ov_approved_company_job_id,
    DROP COLUMN IF EXISTS ov_approved_filed_company_job_id;
ALTER TABLE public.orders_visits_teams DROP COLUMN IF EXISTS company_job_id;
ALTER TABLE public.users DROP COLUMN IF EXISTS company_job_id;

DELETE FROM public.cfg_audits_tables WHERE table_name = 'cfg_companies_jobs';
DROP TABLE IF EXISTS public.cfg_companies_jobs;  -- leva junto o gatilho da trava
DROP FUNCTION IF EXISTS public.fn_guard_companies_jobs_in_use();

NOTIFY pgrst, 'reload schema';

COMMIT;
