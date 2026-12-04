-- Endereço da posição da unidade (cfg_units_assets_tags). Complementa a 20261223.
-- Aplicar no SQL Editor ANTES de publicar o app. Idempotente.
ALTER TABLE public.cfg_units_assets_tags ADD COLUMN IF NOT EXISTS address text;

NOTIFY pgrst, 'reload schema';
