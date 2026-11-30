-- ============================================================================
-- Migration: 20261211_create_units_documents.sql
-- Plano: docs/PLANO_DOCUMENTOS_UNIDADES.md
-- Aplicar manualmente no SQL Editor do Supabase.
--
-- Entrega:
--   1. cfg_units_documents_types — tipos de documento (com carga inicial)
--   2. units_documents           — PDFs das unidades (o arquivo fica no R2)
--   3. Rotas units_documents e units_documents_types
--   4. RLS por permissão de rota e gatilhos de proteção
--
-- Exclusão é sempre lógica (is_deleted): o app não tem DELETE nestas tabelas.
-- Idempotente.
-- ============================================================================

BEGIN;

-- ── 0) Pré-requisitos ──────────────────────────────────────────────────────
DO $$
BEGIN
    IF to_regclass('public.units') IS NULL
       OR to_regclass('public.users') IS NULL
       OR to_regclass('public.cfg_routes') IS NULL
       OR to_regprocedure('public.fc_has_route_permission(character varying, character varying)') IS NULL THEN
        RAISE EXCEPTION 'Estrutura base ausente: units, users, cfg_routes ou fc_has_route_permission';
    END IF;
END $$;

-- ── 1) Tabelas ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.cfg_units_documents_types (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    description varchar(120) NOT NULL CHECK (btrim(description) <> ''),
    is_deleted  boolean NOT NULL DEFAULT false,
    created_at  timestamp without time zone NOT NULL DEFAULT timezone('America/Sao_Paulo', now()),
    updated_at  timestamp without time zone
);

CREATE UNIQUE INDEX IF NOT EXISTS cfg_units_documents_types_description_key
    ON public.cfg_units_documents_types (lower(description))
    WHERE is_deleted = false;

CREATE TABLE IF NOT EXISTS public.units_documents (
    id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    unit_id            bigint NOT NULL REFERENCES public.units (id),
    type_id            bigint NOT NULL REFERENCES public.cfg_units_documents_types (id),
    title              varchar(200) NOT NULL CHECK (btrim(title) <> ''),
    document_date      date NOT NULL,
    expires_at         date,
    file_path          text NOT NULL,
    file_name          text NOT NULL,
    original_file_name text NOT NULL,
    file_size_bytes    bigint NOT NULL,
    created_at         timestamp without time zone NOT NULL DEFAULT timezone('America/Sao_Paulo', now()),
    created_user_id    bigint,
    updated_at         timestamp without time zone,
    updated_user_id    bigint,
    is_deleted         boolean NOT NULL DEFAULT false,
    deleted_at         timestamp without time zone,
    deleted_user_id    bigint,
    CONSTRAINT units_documents_expires_check CHECK (expires_at IS NULL OR expires_at >= document_date)
);

CREATE INDEX IF NOT EXISTS units_documents_unit_id_idx
    ON public.units_documents (unit_id)
    WHERE is_deleted = false;

INSERT INTO public.cfg_units_documents_types (description)
SELECT d.description
  FROM (VALUES ('Desenho'), ('Planta'), ('Diagrama'), ('Laudo'), ('Análise de risco'), ('Outros')) AS d (description)
 WHERE NOT EXISTS (SELECT 1 FROM public.cfg_units_documents_types t
                    WHERE lower(t.description) = lower(d.description));

-- ── 2) Rotas ───────────────────────────────────────────────────────────────
SELECT setval(
    pg_get_serial_sequence('public.cfg_routes', 'id'),
    GREATEST(
        (SELECT COALESCE(MAX(id), 1) FROM public.cfg_routes),
        (SELECT last_value FROM public.cfg_routes_id_seq)
    )
);

-- Quem aplicou a primeira versão tem a rota com a chave antiga: renomeia mantendo
-- o id, e com ele as permissões já liberadas nos perfis.
UPDATE public.cfg_routes
   SET route_key = 'units_documents_types'
 WHERE route_key = 'settings_units_documents_types'
   AND NOT EXISTS (SELECT 1 FROM public.cfg_routes WHERE route_key = 'units_documents_types');

INSERT INTO public.cfg_routes (route_key, route_path, description, icon, parent_id, order_index, is_available)
VALUES
    ('units_documents', '/units/documents', 'Documentos das Unidades', 'picture_as_pdf',
     (SELECT id FROM public.cfg_routes WHERE route_key = 'units'), 30, true),
    ('units_documents_types', '/settings/unit-document-types', 'Tipos de Documento (Unidades)', 'description',
     (SELECT id FROM public.cfg_routes WHERE route_key = 'settings'), 31, true)
ON CONFLICT (route_key) DO NOTHING;

-- ── 3) Gatilhos de proteção ────────────────────────────────────────────────
-- A RLS libera o UPDATE para quem edita OU exclui; aqui se separa o que cada
-- permissão pode mudar e se preenche a autoria, ignorando o que o app enviar.
-- Sem usuário autenticado (SQL Editor, service_role) não há restrição.
CREATE OR REPLACE FUNCTION public.fc_units_documents_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user_id bigint;
    v_now     timestamp := timezone('America/Sao_Paulo', now());
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT u.id INTO v_user_id FROM public.users u WHERE u.uuid = auth.uid() LIMIT 1;

    IF TG_OP = 'INSERT' THEN
        NEW.created_at      := v_now;
        NEW.created_user_id := v_user_id;
        NEW.updated_at      := NULL;
        NEW.updated_user_id := NULL;
        NEW.deleted_at      := NULL;
        NEW.deleted_user_id := NULL;
        RETURN NEW;
    END IF;

    IF NEW.is_deleted IS DISTINCT FROM OLD.is_deleted
       AND NOT public.fc_has_route_permission('units_documents', 'delete') THEN
        RAISE EXCEPTION 'Sem permissão para excluir' USING ERRCODE = '42501';
    END IF;

    IF (NEW.type_id, NEW.title, NEW.document_date, NEW.expires_at)
       IS DISTINCT FROM (OLD.type_id, OLD.title, OLD.document_date, OLD.expires_at)
       AND NOT public.fc_has_route_permission('units_documents', 'edit') THEN
        RAISE EXCEPTION 'Sem permissão para editar' USING ERRCODE = '42501';
    END IF;

    IF (NEW.unit_id, NEW.file_path, NEW.file_name, NEW.original_file_name, NEW.file_size_bytes)
       IS DISTINCT FROM (OLD.unit_id, OLD.file_path, OLD.file_name, OLD.original_file_name, OLD.file_size_bytes) THEN
        RAISE EXCEPTION 'O arquivo de um documento não pode ser trocado' USING ERRCODE = '42501';
    END IF;

    NEW.created_at      := OLD.created_at;
    NEW.created_user_id := OLD.created_user_id;
    NEW.updated_at      := v_now;
    NEW.updated_user_id := v_user_id;

    IF NEW.is_deleted IS DISTINCT FROM OLD.is_deleted THEN
        NEW.deleted_at      := CASE WHEN NEW.is_deleted THEN v_now END;
        NEW.deleted_user_id := CASE WHEN NEW.is_deleted THEN v_user_id END;
    ELSE
        NEW.deleted_at      := OLD.deleted_at;
        NEW.deleted_user_id := OLD.deleted_user_id;
    END IF;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.fc_units_documents_types_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_now timestamp := timezone('America/Sao_Paulo', now());
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        NEW.created_at := v_now;
        NEW.updated_at := NULL;
        RETURN NEW;
    END IF;

    IF NEW.is_deleted IS DISTINCT FROM OLD.is_deleted
       AND NOT public.fc_has_route_permission('units_documents_types', 'delete') THEN
        RAISE EXCEPTION 'Sem permissão para excluir' USING ERRCODE = '42501';
    END IF;

    IF NEW.description IS DISTINCT FROM OLD.description
       AND NOT public.fc_has_route_permission('units_documents_types', 'edit') THEN
        RAISE EXCEPTION 'Sem permissão para editar' USING ERRCODE = '42501';
    END IF;

    NEW.created_at := OLD.created_at;
    NEW.updated_at := v_now;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fc_units_documents_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fc_units_documents_types_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_units_documents_guard ON public.units_documents;
CREATE TRIGGER trg_units_documents_guard
    BEFORE INSERT OR UPDATE ON public.units_documents
    FOR EACH ROW EXECUTE FUNCTION public.fc_units_documents_guard();

DROP TRIGGER IF EXISTS trg_units_documents_types_guard ON public.cfg_units_documents_types;
CREATE TRIGGER trg_units_documents_types_guard
    BEFORE INSERT OR UPDATE ON public.cfg_units_documents_types
    FOR EACH ROW EXECUTE FUNCTION public.fc_units_documents_types_guard();

-- ── 4) RLS e privilégios (sem DELETE) ──────────────────────────────────────
ALTER TABLE public.cfg_units_documents_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.units_documents ENABLE ROW LEVEL SECURITY;

-- O Supabase concede tudo por padrão a anon/authenticated: tira e devolve o necessário.
REVOKE ALL ON TABLE public.cfg_units_documents_types, public.units_documents FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.cfg_units_documents_types, public.units_documents TO authenticated;
GRANT ALL ON TABLE public.cfg_units_documents_types, public.units_documents TO service_role;

DROP POLICY IF EXISTS units_documents_select ON public.units_documents;
CREATE POLICY units_documents_select ON public.units_documents
    FOR SELECT TO authenticated
    USING (public.fc_has_route_permission('units', 'view'));

DROP POLICY IF EXISTS units_documents_insert ON public.units_documents;
CREATE POLICY units_documents_insert ON public.units_documents
    FOR INSERT TO authenticated
    WITH CHECK (public.fc_has_route_permission('units_documents', 'create') AND is_deleted = false);

DROP POLICY IF EXISTS units_documents_update ON public.units_documents;
CREATE POLICY units_documents_update ON public.units_documents
    FOR UPDATE TO authenticated
    USING (public.fc_has_route_permission('units_documents', 'edit')
           OR public.fc_has_route_permission('units_documents', 'delete'))
    WITH CHECK (public.fc_has_route_permission('units_documents', 'edit')
                OR public.fc_has_route_permission('units_documents', 'delete'));

DROP POLICY IF EXISTS units_documents_types_select ON public.cfg_units_documents_types;
CREATE POLICY units_documents_types_select ON public.cfg_units_documents_types
    FOR SELECT TO authenticated
    USING (true);

DROP POLICY IF EXISTS units_documents_types_insert ON public.cfg_units_documents_types;
CREATE POLICY units_documents_types_insert ON public.cfg_units_documents_types
    FOR INSERT TO authenticated
    WITH CHECK (public.fc_has_route_permission('units_documents_types', 'create'));

DROP POLICY IF EXISTS units_documents_types_update ON public.cfg_units_documents_types;
CREATE POLICY units_documents_types_update ON public.cfg_units_documents_types
    FOR UPDATE TO authenticated
    USING (public.fc_has_route_permission('units_documents_types', 'edit')
           OR public.fc_has_route_permission('units_documents_types', 'delete'))
    WITH CHECK (public.fc_has_route_permission('units_documents_types', 'edit')
                OR public.fc_has_route_permission('units_documents_types', 'delete'));

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência (rodar depois):
--   SELECT tablename, policyname, cmd FROM pg_policies
--    WHERE tablename IN ('units_documents', 'cfg_units_documents_types') ORDER BY 1, 2;   -- 6 linhas
--   SELECT route_key, parent_id FROM public.cfg_routes
--    WHERE route_key IN ('units_documents', 'units_documents_types');            -- 2 linhas
--   SELECT description FROM public.cfg_units_documents_types ORDER BY id;                 -- 6 tipos
