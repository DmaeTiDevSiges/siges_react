-- ============================================================================
-- Migration: 20261253_index_rentals_allocations_ovv.sql
-- Desde a 20261250, as funções fc_vehicle_rental_* procuram o rateio de cada
-- linha de Km (vehicles_rentals_allocations.ovv_id). Não havia índice que começasse
-- por ovv_id, e a tabela era percorrida para cada linha, deixando Transportes lento.
--
-- Só cria o índice: nenhum dado ou função muda.
-- Aplicar manualmente no SQL Editor. Idempotente.
-- Reverter: DROP INDEX IF EXISTS public.idx_vehicles_rentals_allocations_ovv;
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_vehicles_rentals_allocations_ovv
    ON public.vehicles_rentals_allocations (ovv_id);

ANALYZE public.vehicles_rentals_allocations;

-- Conferência: 1 linha.
SELECT indexname FROM pg_indexes
WHERE schemaname = 'public' AND indexname = 'idx_vehicles_rentals_allocations_ovv';
