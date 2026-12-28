-- ==============================================================================
-- Migration: 20261296_assets_searchable_without_brand.sql
-- A busca de ativos (assets.searchable) deixa de incluir a coluna `brand`. A marca
-- do formulário é um atributo do tipo de ativo; a coluna guarda o texto antigo e
-- trazia ativos errados (ex.: busca por "corsan" achava a marca "FLYGT (CORSAN)").
-- A marca atual continua na busca quando faz parte da descrição.
--
--   1. fc_assets_searchable_update: código, descrição, modelo e nº de série.
--   2. Recalcula o searchable só dos ativos em que ele muda.
--
-- Não apaga a coluna `brand` nem altera outros dados. Idempotente.
-- Não precisa reiniciar o "rest".
-- Reverter: 20261296_assets_searchable_without_brand_DOWN.sql
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fc_assets_searchable_update() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
BEGIN
    NEW.searchable = btrim(concat_ws(' ', NEW.code, NEW.description, NEW.model, NEW.serial));
    RETURN NEW;
END;
$$;

-- Dispara o gatilho (BEFORE UPDATE), que refaz o searchable.
UPDATE public.assets SET code = code
 WHERE searchable IS DISTINCT FROM btrim(concat_ws(' ', code, description, model, serial));

COMMIT;

-- Conferência: deve voltar só o CORSAN.
SELECT id, code, description, searchable
  FROM public.assets
 WHERE searchable ILIKE '%corsan%' AND NOT COALESCE(is_deleted, false);
