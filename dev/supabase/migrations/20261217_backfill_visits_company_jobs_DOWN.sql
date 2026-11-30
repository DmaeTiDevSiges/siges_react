-- Desfaz 20261217_backfill_visits_company_jobs.sql (rodar no SQL Editor).
-- Só limpa o que a migration preencheu e que não mudou depois.

BEGIN;

UPDATE public.orders_visits_teams t
   SET company_job_id = NULL
  FROM public.bkp_20261217_visits_company_jobs b
 WHERE b.column_name = 'team'
   AND b.record_id = t.id
   AND t.company_job_id = b.company_job_id;

DO $$
DECLARE
    col text;
BEGIN
    FOR col IN
        SELECT DISTINCT column_name FROM public.bkp_20261217_visits_company_jobs WHERE column_name <> 'team'
    LOOP
        EXECUTE format($sql$
            UPDATE public.orders_visits v
               SET %1$I = NULL
              FROM public.bkp_20261217_visits_company_jobs b
             WHERE b.column_name = %1$L
               AND b.record_id = v.id
               AND v.%1$I = b.company_job_id
               AND (v.ov_ended_at < v.ov_started_at) IS NOT TRUE
        $sql$, col);
    END LOOP;
END $$;

DROP TABLE public.bkp_20261217_visits_company_jobs;

COMMIT;
