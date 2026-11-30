-- Preenche o cargo nas visitas anteriores ao cadastro de cargos.
--
-- ATENÇÃO: grava o cargo ATUAL do usuário nos registros sem cargo. Quem mudou de cargo
-- desde a visita aparecerá com o de hoje (altera a decisão do desenho de 28/11/2026,
-- que não previa preenchimento retroativo).
--
-- - Só preenche campos vazios; cargo já registrado não muda.
-- - Usuário sem cargo continua em branco: cadastre antes. Pode rodar de novo depois.
-- - Cargo registrado em visita deixa de aceitar edição de código/descrição pelo app.
-- - Cada linha alterada gera um registro em audits_logs.
-- - Rodar no SQL Editor (os gatilhos só aceitam o valor informado sem usuário logado).
-- - Desfazer: 20261217_backfill_visits_company_jobs_DOWN.sql
--
-- Prévia (opcional, rodar sozinha antes):
--   SELECT count(*) FILTER (WHERE u.company_job_id IS NOT NULL) AS serao_preenchidos,
--          count(*) FILTER (WHERE u.company_job_id IS NULL)     AS usuario_sem_cargo
--     FROM public.orders_visits_teams t JOIN public.users u ON u.id = t.user_id
--    WHERE t.company_job_id IS NULL;

BEGIN;

-- Guarda o que foi preenchido, para permitir desfazer.
CREATE TABLE IF NOT EXISTS public.bkp_20261217_visits_company_jobs (
    column_name    text   NOT NULL,
    record_id      bigint NOT NULL,
    company_job_id bigint NOT NULL,
    PRIMARY KEY (column_name, record_id)
);
ALTER TABLE public.bkp_20261217_visits_company_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bkp_20261217_visits_company_jobs FROM anon, authenticated;

-- 1) Equipe das visitas (código abaixo do apelido)
WITH upd AS (
    UPDATE public.orders_visits_teams t
       SET company_job_id = u.company_job_id
      FROM public.users u
     WHERE u.id = t.user_id
       AND t.company_job_id IS NULL
       AND u.company_job_id IS NOT NULL
    RETURNING t.id, t.company_job_id
)
INSERT INTO public.bkp_20261217_visits_company_jobs (column_name, record_id, company_job_id)
SELECT 'team', id, company_job_id FROM upd
ON CONFLICT (column_name, record_id) DO UPDATE SET company_job_id = EXCLUDED.company_job_id;

-- 2) Aprovações das visitas (quadro de aprovações do PDF)
DO $$
DECLARE
    etapa text;
BEGIN
    FOREACH etapa IN ARRAY ARRAY['reported', 'revised', 'disapproved', 'approved', 'approved_filed'] LOOP
        EXECUTE format($sql$
            WITH upd AS (
                UPDATE public.orders_visits v
                   SET %1$I = u.company_job_id
                  FROM public.users u
                 WHERE u.id = v.%2$I
                   AND v.%1$I IS NULL
                   AND u.company_job_id IS NOT NULL
                   -- Datas inconsistentes fariam o gatilho de duração abortar tudo.
                   AND (v.ov_ended_at < v.ov_started_at) IS NOT TRUE
                RETURNING v.id, v.%1$I AS job_id
            )
            INSERT INTO public.bkp_20261217_visits_company_jobs (column_name, record_id, company_job_id)
            SELECT %1$L, id, job_id FROM upd
            ON CONFLICT (column_name, record_id) DO UPDATE SET company_job_id = EXCLUDED.company_job_id
        $sql$, 'ov_' || etapa || '_company_job_id', 'ov_' || etapa || '_user_id');
    END LOOP;
END $$;

COMMIT;

-- Conferência: quantos registros foram preenchidos.
SELECT column_name, count(*) AS preenchidos
  FROM public.bkp_20261217_visits_company_jobs
 GROUP BY column_name
 ORDER BY column_name;
