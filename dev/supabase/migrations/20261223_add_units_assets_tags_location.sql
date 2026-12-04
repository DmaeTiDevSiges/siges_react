-- Localização geográfica das posições da unidade (cfg_units_assets_tags).
-- Dado fixo de cadastro: não é o GPS de quem informa a disponibilidade.
-- Aplicar no SQL Editor ANTES de publicar o app. Idempotente.
ALTER TABLE public.cfg_units_assets_tags ADD COLUMN IF NOT EXISTS latitude double precision;
ALTER TABLE public.cfg_units_assets_tags ADD COLUMN IF NOT EXISTS longitude double precision;

ALTER TABLE public.cfg_units_assets_tags DROP CONSTRAINT IF EXISTS cfg_units_assets_tags_location_check;
ALTER TABLE public.cfg_units_assets_tags ADD CONSTRAINT cfg_units_assets_tags_location_check CHECK (
    (latitude IS NULL AND longitude IS NULL)
    OR (latitude IS NOT NULL AND longitude IS NOT NULL
        AND latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180)
);

NOTIFY pgrst, 'reload schema';
