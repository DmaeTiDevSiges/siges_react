-- Reverte a 20261221. O app volta ao comportamento por prazo.
DO $$
DECLARE
    t text;
    e text;
BEGIN
    FOREACH t IN ARRAY ARRAY['units', 'clients', 'cfg_companies', 'cfg_systems', 'cfg_units_types',
        'cfg_units_statuses', 'cfg_assets_tags', 'cfg_assets_tags_subs', 'cfg_assets_statuses',
        'cfg_assets_available_processing', 'cfg_assets_unavailable_reasons', 'users',
        'cfg_units_assets_tags', 'cfg_units_assets_tags_links']
    LOOP
        FOREACH e IN ARRAY ARRAY['insert', 'update', 'delete'] LOOP
            EXECUTE format('DROP TRIGGER IF EXISTS trg_offline_version_%s ON public.%I', e, t);
        END LOOP;
    END LOOP;
END;
$$;

DROP FUNCTION IF EXISTS public.fn_offline_data_versions(text[]);
DROP FUNCTION IF EXISTS public.fn_offline_trg_disp_cadastros();
DROP FUNCTION IF EXISTS public.fn_offline_trg_disp_setores();
DROP FUNCTION IF EXISTS public.fn_offline_bump_version(text, bigint);
DROP TABLE IF EXISTS public.offline_data_versions;

NOTIFY pgrst, 'reload schema';
