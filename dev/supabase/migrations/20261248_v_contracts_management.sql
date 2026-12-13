-- ==============================================================================
-- Migration: 20261248_v_contracts_management.sql
-- Gestão de Contratos (acompanhamento): executado por contrato.
-- REGRA DE "EXECUTADO": soma de ov_total_value de TODAS as visitas não excluídas
-- do contrato (v_orders_visits já filtra is_deleted = false), a mesma base do card
-- "Todos" do dashboard de visitas (20261247). Para contar só as aprovadas, acrescente
-- o filtro de ov_processing_id no ponto marcado "FILTRO DE STATUS" abaixo.
-- Mês de referência: ov_started_at (ou data da solicitação), timestamp sem offset =
-- horário de São Paulo, então não há conversão de fuso.
-- Aplicar manualmente no SQL Editor. Idempotente.
-- Reverter: 20261248_v_contracts_management_DOWN.sql
-- ==============================================================================

BEGIN;

CREATE OR REPLACE VIEW public.v_contracts_management WITH (security_invoker = true) AS
WITH visits AS (
    SELECT o.o_contract_id                              AS contract_id,
           COALESCE(o.ov_total_value, 0)::numeric       AS total,
           COALESCE(o.ov_started_at, o.o_requested_at)  AS ref_date
      FROM public.v_orders_visits o
     WHERE o.o_contract_id IS NOT NULL
       -- FILTRO DE STATUS: (nenhum — todas as visitas não excluídas)
),
by_month AS (
    SELECT contract_id,
           to_char(ref_date, 'YYYY-MM') AS month,
           SUM(total)                   AS value
      FROM visits
     WHERE ref_date IS NOT NULL
     GROUP BY contract_id, to_char(ref_date, 'YYYY-MM')
),
monthly AS (
    SELECT contract_id,
           jsonb_agg(jsonb_build_object('month', month, 'value', value) ORDER BY month) AS monthly
      FROM by_month
     GROUP BY contract_id
),
totals AS (
    SELECT contract_id,
           SUM(total)    AS executed_value,
           COUNT(*)::int AS visits_count,
           MAX(ref_date) AS last_visit_date
      FROM visits
     GROUP BY contract_id
)
SELECT t.contract_id,
       t.executed_value,
       t.visits_count,
       t.last_visit_date,
       COALESCE(m.monthly, '[]'::jsonb) AS monthly
  FROM totals t
  LEFT JOIN monthly m ON m.contract_id = t.contract_id;

GRANT SELECT ON public.v_contracts_management TO authenticated;

COMMENT ON VIEW public.v_contracts_management IS 'Gestão de Contratos: valor executado (soma do total das visitas não excluídas), contagem, última visita e série mensal por contrato.';

COMMIT;
