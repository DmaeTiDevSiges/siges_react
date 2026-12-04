-- Desfaz a 20261223. ATENÇÃO: apaga as localizações cadastradas.
ALTER TABLE public.cfg_units_assets_tags DROP CONSTRAINT IF EXISTS cfg_units_assets_tags_location_check;
ALTER TABLE public.cfg_units_assets_tags DROP COLUMN IF EXISTS latitude;
ALTER TABLE public.cfg_units_assets_tags DROP COLUMN IF EXISTS longitude;

NOTIFY pgrst, 'reload schema';
