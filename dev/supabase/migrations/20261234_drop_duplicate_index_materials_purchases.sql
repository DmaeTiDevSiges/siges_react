-- ==============================================================================
-- Migration: 20261234_drop_duplicate_index_materials_purchases.sql
-- Aplicar após a 20261233. Idempotente.
-- Linter 0009 (duplicate_index): a 20261229 criou
-- idx_materials_purchases_material_id, igual ao idx_material_purchases_material
-- já existente em materials_purchases (material_id). Fica o original.
-- Reverter: 20261234_drop_duplicate_index_materials_purchases_DOWN.sql
-- ==============================================================================
BEGIN;

DROP INDEX IF EXISTS public.idx_materials_purchases_material_id;

COMMIT;
