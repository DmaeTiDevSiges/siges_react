-- Reverte a 20261296: a marca (coluna brand) volta ao searchable.
BEGIN;

CREATE OR REPLACE FUNCTION public.fc_assets_searchable_update() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
BEGIN
    NEW.searchable = btrim(concat_ws(' ', NEW.code, NEW.description, NEW.brand, NEW.model, NEW.serial));
    RETURN NEW;
END;
$$;

UPDATE public.assets SET code = code
 WHERE searchable IS DISTINCT FROM btrim(concat_ws(' ', code, description, brand, model, serial));

COMMIT;
