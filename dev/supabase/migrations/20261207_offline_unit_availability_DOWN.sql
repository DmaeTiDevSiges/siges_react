-- ==============================================================================
-- Reverte 20261207_offline_unit_availability.sql
-- APAGA as marcas dos informes feitos sem internet (os informes permanecem).
-- Publique antes uma versão do app sem o informe sem internet.
-- Sem CASCADE: se alguma view usar as colunas, o banco recusa em vez de apagar.
-- ==============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.report_unit_asset_tag_availability_offline(uuid, boolean, jsonb);
DROP INDEX IF EXISTS public.uq_assets_available_offline_uuid;
ALTER TABLE public.assets_available
    DROP COLUMN IF EXISTS is_offline,
    DROP COLUMN IF EXISTS offline_applied,
    DROP COLUMN IF EXISTS offline_uuid;

NOTIFY pgrst, 'reload schema';

COMMIT;
