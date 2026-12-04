-- Desfaz a 20261224. ATENÇÃO: apaga os endereços cadastrados.
ALTER TABLE public.cfg_units_assets_tags DROP COLUMN IF EXISTS address;

NOTIFY pgrst, 'reload schema';
