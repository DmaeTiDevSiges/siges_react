-- ==============================================================================
-- Modo offline: versões de dados mantidas por gatilhos (disponibilidade).
--   disp_cadastros (chave 0)      → cadastros usados pela base de disponibilidade
--   disp_unidade   (chave unit_id) → setores e vínculos de cada unidade
-- Aditiva e idempotente. fn_offline_change_versions (20261122) não muda.
-- Reverter: 20261221_create_offline_data_versions_DOWN.sql
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.offline_data_versions (
    grupo       text      NOT NULL,
    chave       bigint    NOT NULL DEFAULT 0,
    versao      bigint    NOT NULL DEFAULT 1,
    alterado_em timestamp NOT NULL DEFAULT timezone('America/Sao_Paulo', now()),
    PRIMARY KEY (grupo, chave)
);

ALTER TABLE public.offline_data_versions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS offline_data_versions_select ON public.offline_data_versions;
CREATE POLICY offline_data_versions_select ON public.offline_data_versions
    FOR SELECT TO authenticated USING (true);
REVOKE ALL ON public.offline_data_versions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.offline_data_versions TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_offline_bump_version(p_grupo text, p_chave bigint)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
    INSERT INTO public.offline_data_versions AS v (grupo, chave)
    VALUES (p_grupo, p_chave)
    ON CONFLICT (grupo, chave) DO UPDATE
       SET versao = v.versao + 1, alterado_em = timezone('America/Sao_Paulo', now());
$$;
REVOKE ALL ON FUNCTION public.fn_offline_bump_version(text, bigint) FROM PUBLIC, anon, authenticated;

-- Cadastros: um incremento por comando. No UPDATE, só se algo mudou de fato;
-- com argumentos no gatilho, só essas colunas contam (ex.: users.last_online não).
CREATE OR REPLACE FUNCTION public.fn_offline_trg_disp_cadastros()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_changed boolean;
BEGIN
    IF TG_OP = 'INSERT' THEN
        v_changed := EXISTS (SELECT 1 FROM new_rows);
    ELSIF TG_OP = 'DELETE' THEN
        v_changed := EXISTS (SELECT 1 FROM old_rows);
    ELSIF TG_NARGS = 0 THEN
        v_changed := EXISTS (SELECT to_jsonb(o) FROM old_rows o EXCEPT SELECT to_jsonb(n) FROM new_rows n);
    ELSE
        v_changed := EXISTS (
            SELECT (SELECT jsonb_object_agg(c, to_jsonb(o) -> c) FROM unnest(TG_ARGV) c) FROM old_rows o
            EXCEPT
            SELECT (SELECT jsonb_object_agg(c, to_jsonb(n) -> c) FROM unnest(TG_ARGV) c) FROM new_rows n);
    END IF;
    IF v_changed THEN
        PERFORM public.fn_offline_bump_version('disp_cadastros', 0);
    END IF;
    RETURN NULL;
END;
$$;

-- Setores: cada unidade distinta uma vez, em ordem crescente (evita deadlock).
CREATE OR REPLACE FUNCTION public.fn_offline_trg_disp_setores()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_rows jsonb;
    v_unit bigint;
BEGIN
    IF TG_OP = 'INSERT' THEN
        SELECT jsonb_agg(to_jsonb(n)) INTO v_rows FROM new_rows n;
    ELSIF TG_OP = 'DELETE' THEN
        SELECT jsonb_agg(to_jsonb(o)) INTO v_rows FROM old_rows o;
    ELSE
        -- Linhas que mudaram, antes e depois (troca de unidade atinge as duas).
        SELECT jsonb_agg(x.j) INTO v_rows FROM (
            (SELECT to_jsonb(o) AS j FROM old_rows o EXCEPT SELECT to_jsonb(n) FROM new_rows n)
            UNION ALL
            (SELECT to_jsonb(n) FROM new_rows n EXCEPT SELECT to_jsonb(o) FROM old_rows o)
        ) x;
    END IF;

    IF TG_TABLE_NAME = 'cfg_units_assets_tags' THEN
        FOR v_unit IN
            SELECT DISTINCT (r ->> 'unit_id')::bigint FROM jsonb_array_elements(v_rows) r
             WHERE r ->> 'unit_id' IS NOT NULL ORDER BY 1
        LOOP
            PERFORM public.fn_offline_bump_version('disp_unidade', v_unit);
        END LOOP;
    ELSE
        FOR v_unit IN
            SELECT DISTINCT t.unit_id FROM jsonb_array_elements(v_rows) r
              JOIN public.cfg_units_assets_tags t ON t.id = (r ->> 'unit_asset_tag_id')::bigint
             WHERE t.unit_id IS NOT NULL ORDER BY 1
        LOOP
            PERFORM public.fn_offline_bump_version('disp_unidade', v_unit);
        END LOOP;
    END IF;
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_offline_trg_disp_cadastros() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_offline_trg_disp_setores() FROM PUBLIC, anon, authenticated;

-- Tabelas de transição exigem um gatilho por evento.
DO $$
DECLARE
    r record;
    e text;
    v_ref text;
BEGIN
    FOR r IN
        SELECT * FROM (VALUES
            ('units', 'cadastros', ''),
            ('clients', 'cadastros', '''id'', ''name'''),
            ('cfg_companies', 'cadastros', ''),
            ('cfg_systems', 'cadastros', ''),
            ('cfg_units_types', 'cadastros', ''),
            ('cfg_units_statuses', 'cadastros', ''),
            ('cfg_assets_tags', 'cadastros', ''),
            ('cfg_assets_tags_subs', 'cadastros', ''),
            ('cfg_assets_statuses', 'cadastros', ''),
            ('cfg_assets_available_processing', 'cadastros', ''),
            ('cfg_assets_unavailable_reasons', 'cadastros', ''),
            ('users', 'cadastros', '''id'', ''name_short'''),
            ('cfg_units_assets_tags', 'setores', ''),
            ('cfg_units_assets_tags_links', 'setores', '')
        ) AS t(tabela, tipo, colunas)
    LOOP
        FOREACH e IN ARRAY ARRAY['insert', 'update', 'delete'] LOOP
            v_ref := CASE e
                WHEN 'insert' THEN 'NEW TABLE AS new_rows'
                WHEN 'delete' THEN 'OLD TABLE AS old_rows'
                ELSE 'OLD TABLE AS old_rows NEW TABLE AS new_rows' END;
            EXECUTE format('DROP TRIGGER IF EXISTS trg_offline_version_%s ON public.%I', e, r.tabela);
            EXECUTE format(
                'CREATE TRIGGER trg_offline_version_%s AFTER %s ON public.%I REFERENCING %s FOR EACH STATEMENT EXECUTE FUNCTION public.fn_offline_trg_disp_%s(%s)',
                e, upper(e), r.tabela, v_ref, r.tipo, r.colunas);
        END LOOP;
    END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_offline_data_versions(p_groups text[])
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$
    SELECT COALESCE(jsonb_object_agg(g.grupo, g.chaves), '{}'::jsonb)
      FROM (SELECT grupo, jsonb_object_agg(chave::text, versao::text) AS chaves
              FROM public.offline_data_versions
             WHERE grupo = ANY (p_groups)
             GROUP BY grupo) g;
$$;
REVOKE ALL ON FUNCTION public.fn_offline_data_versions(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_offline_data_versions(text[]) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
