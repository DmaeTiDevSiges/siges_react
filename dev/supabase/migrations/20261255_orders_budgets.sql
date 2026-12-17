-- ============================================================================
-- Migration: 20261255_orders_budgets.sql
-- Spec: docs/superpowers/specs/2026-12-17-orcamentos-os-design.md
-- Aplicar manualmente no SQL Editor do Supabase.
--
-- Entrega:
--   1. orders_budgets            — orçamentos da OS (valor inicial e final)
--   2. orders_budgets_documents  — anexos (o arquivo fica no R2)
--   3. Rota orders_budgets (nenhum perfil recebe a permissão automaticamente)
--   4. Funções de enviar, aprovar e rejeitar
--
-- O app só grava rascunho: situação, valores finais, empresa e autoria não têm
-- privilégio de escrita e só mudam pelos gatilhos e pelas funções.
-- Idempotente.
-- ============================================================================

BEGIN;

-- ── 0) Pré-requisitos ──────────────────────────────────────────────────────
DO $$
DECLARE
    v_missing text;
BEGIN
    SELECT string_agg(c.t || '.' || c.col, ', ') INTO v_missing
      FROM (VALUES
        ('orders', 'id'), ('orders', 'contract_id'), ('orders', 'is_deleted'),
        ('contracts', 'id'), ('contracts', 'client_company_id'),
        ('contracts_managers', 'contract_id'), ('contracts_managers', 'manager_id'),
        ('contracts_managers', 'role'), ('contracts_managers', 'is_deleted'),
        ('users', 'id'), ('users', 'uuid'), ('users', 'company_id'), ('users', 'is_admin_super'), ('users', 'name_short'),
        ('users', 'team_id'), ('cfg_teams', 'id'), ('cfg_teams', 'company_id'),
        ('cfg_companies', 'id'), ('cfg_companies', 'description'), ('cfg_routes', 'route_key')
      ) AS c (t, col)
     WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns i
                        WHERE i.table_schema = 'public' AND i.table_name = c.t AND i.column_name = c.col);
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Estrutura base ausente: %', v_missing;
    END IF;
    IF to_regprocedure('public.fc_has_route_permission(character varying, character varying)') IS NULL THEN
        RAISE EXCEPTION 'Estrutura base ausente: fc_has_route_permission';
    END IF;
END $$;

-- ── 1) Tabelas ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.orders_budgets (
    id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id          bigint NOT NULL REFERENCES public.orders (id),
    company_id        bigint NOT NULL REFERENCES public.cfg_companies (id),
    description       varchar(200) NOT NULL CHECK (btrim(description) <> ''),
    number            varchar(60),
    budget_date       date NOT NULL,
    expires_at        date,
    notes             text,
    status            text NOT NULL DEFAULT 'draft'
                      CHECK (status IN ('draft', 'waiting', 'approved', 'rejected')),
    initial_services  numeric(14,2) NOT NULL DEFAULT 0 CHECK (initial_services >= 0 AND initial_services <> 'NaN'),
    initial_materials numeric(14,2) NOT NULL DEFAULT 0 CHECK (initial_materials >= 0 AND initial_materials <> 'NaN'),
    initial_vehicles  numeric(14,2) NOT NULL DEFAULT 0 CHECK (initial_vehicles >= 0 AND initial_vehicles <> 'NaN'),
    initial_total     numeric(14,2) GENERATED ALWAYS AS (initial_services + initial_materials + initial_vehicles) STORED,
    final_services    numeric(14,2) CHECK (final_services >= 0 AND final_services <> 'NaN'),
    final_materials   numeric(14,2) CHECK (final_materials >= 0 AND final_materials <> 'NaN'),
    final_vehicles    numeric(14,2) CHECK (final_vehicles >= 0 AND final_vehicles <> 'NaN'),
    final_total       numeric(14,2) GENERATED ALWAYS AS (final_services + final_materials + final_vehicles) STORED,
    decision_comments text,
    submitted_at      timestamp without time zone,
    submitted_user_id bigint REFERENCES public.users (id),
    decided_at        timestamp without time zone,
    decided_user_id   bigint REFERENCES public.users (id),
    created_at        timestamp without time zone NOT NULL DEFAULT timezone('America/Sao_Paulo', now()),
    created_user_id   bigint REFERENCES public.users (id),
    updated_at        timestamp without time zone,
    updated_user_id   bigint REFERENCES public.users (id),
    is_deleted        boolean NOT NULL DEFAULT false,
    deleted_at        timestamp without time zone,
    deleted_user_id   bigint REFERENCES public.users (id),
    CONSTRAINT orders_budgets_expires_check CHECK (expires_at IS NULL OR expires_at >= budget_date),
    CONSTRAINT orders_budgets_approved_check CHECK ((status = 'approved') = (final_total IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS orders_budgets_order_id_idx
    ON public.orders_budgets (order_id) WHERE is_deleted = false;

COMMENT ON COLUMN public.orders_budgets.company_id IS 'Empresa do usuário criador na data da criação (definida pelo gatilho)';

CREATE TABLE IF NOT EXISTS public.orders_budgets_documents (
    id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    budget_id          bigint NOT NULL REFERENCES public.orders_budgets (id),
    title              varchar(200) NOT NULL CHECK (btrim(title) <> ''),
    file_path          text NOT NULL,
    file_name          text NOT NULL CHECK (file_name <> '' AND file_name !~ '/'),
    original_file_name text NOT NULL,
    file_size_bytes    bigint NOT NULL CHECK (file_size_bytes > 0),
    created_at         timestamp without time zone NOT NULL DEFAULT timezone('America/Sao_Paulo', now()),
    created_user_id    bigint REFERENCES public.users (id),
    is_deleted         boolean NOT NULL DEFAULT false,
    deleted_at         timestamp without time zone,
    deleted_user_id    bigint REFERENCES public.users (id)
);

CREATE INDEX IF NOT EXISTS orders_budgets_documents_budget_id_idx
    ON public.orders_budgets_documents (budget_id) WHERE is_deleted = false;

-- ── 2) Rota ────────────────────────────────────────────────────────────────
SELECT setval(
    pg_get_serial_sequence('public.cfg_routes', 'id'),
    GREATEST(
        (SELECT COALESCE(MAX(id), 1) FROM public.cfg_routes),
        (SELECT last_value FROM public.cfg_routes_id_seq)
    )
);

INSERT INTO public.cfg_routes (route_key, route_path, description, icon, parent_id, order_index, is_available)
VALUES ('orders_budgets', '/orders/budgets', 'Orçamentos da OS', 'request_quote',
        (SELECT id FROM public.cfg_routes WHERE route_key = 'orders'), 32, true)
ON CONFLICT (route_key) DO NOTHING;

-- ── 3) Funções auxiliares ──────────────────────────────────────────────────
-- Empresa do usuário = empresa da equipe; sem equipe, users.company_id (mesma regra de
-- fn_users_caller e dos cargos). O app lê a empresa por aqui para não divergir.
CREATE OR REPLACE FUNCTION public.fc_order_budget_user()
RETURNS TABLE (user_id bigint, company_id bigint, is_super boolean)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT u.id, COALESCE(t.company_id, u.company_id), COALESCE(u.is_admin_super, false)
      FROM public.users u
      LEFT JOIN public.cfg_teams t ON t.id = u.team_id
     WHERE u.uuid = auth.uid()
     LIMIT 1;
$$;

/* Mesma regra da aprovação de custos da visita: gestor do contrato ou super admin. */
CREATE OR REPLACE FUNCTION public.fc_order_budget_can_decide(p_order_id bigint)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1
          FROM public.fc_order_budget_user() me
         WHERE me.is_super
            OR EXISTS (SELECT 1
                         FROM public.orders o
                         JOIN public.contracts_managers m ON m.contract_id = o.contract_id
                        WHERE o.id = p_order_id
                          AND m.manager_id = me.user_id
                          AND lower(m.role) = 'manager'
                          AND COALESCE(m.is_deleted, false) = false));
$$;

/* Rascunho só para a própria empresa; depois do envio, também cliente e gestores do contrato. */
CREATE OR REPLACE FUNCTION public.fc_order_budget_can_read(p_order_id bigint, p_company_id bigint, p_status text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT public.fc_has_route_permission('orders_budgets', 'view')
       AND EXISTS (
        SELECT 1
          FROM public.fc_order_budget_user() me
         WHERE me.is_super
            OR me.company_id = p_company_id
            OR (p_status <> 'draft' AND EXISTS (
                SELECT 1
                  FROM public.orders o
                  JOIN public.contracts c ON c.id = o.contract_id
                 WHERE o.id = p_order_id
                   AND (c.client_company_id = me.company_id
                        OR EXISTS (SELECT 1 FROM public.contracts_managers m
                                    WHERE m.contract_id = c.id
                                      AND m.manager_id = me.user_id
                                      AND COALESCE(m.is_deleted, false) = false)))));
$$;

-- ── 4) Gatilhos ────────────────────────────────────────────────────────────
-- Sem usuário autenticado (SQL Editor, service_role) não há restrição.
CREATE OR REPLACE FUNCTION public.fc_orders_budgets_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_me  record;
    v_now timestamp := timezone('America/Sao_Paulo', now());
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT * INTO v_me FROM public.fc_order_budget_user();

    IF TG_OP = 'INSERT' THEN
        IF v_me.company_id IS NULL THEN
            RAISE EXCEPTION 'Seu usuário não tem empresa cadastrada.';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public.orders o
                        WHERE o.id = NEW.order_id AND COALESCE(o.is_deleted, false) = false) THEN
            RAISE EXCEPTION 'OS não encontrada.';
        END IF;
        NEW.company_id      := v_me.company_id;
        NEW.status          := 'draft';
        NEW.created_at      := v_now;
        NEW.created_user_id := v_me.user_id;
        RETURN NEW;
    END IF;

    IF NEW.is_deleted IS DISTINCT FROM OLD.is_deleted THEN
        IF NOT public.fc_has_route_permission('orders_budgets', 'delete') THEN
            RAISE EXCEPTION 'Sem permissão para excluir' USING ERRCODE = '42501';
        END IF;
        NEW.deleted_at      := CASE WHEN NEW.is_deleted THEN v_now END;
        NEW.deleted_user_id := CASE WHEN NEW.is_deleted THEN v_me.user_id END;
    END IF;

    IF (NEW.description, NEW.number, NEW.budget_date, NEW.expires_at, NEW.notes,
        NEW.initial_services, NEW.initial_materials, NEW.initial_vehicles)
       IS DISTINCT FROM
       (OLD.description, OLD.number, OLD.budget_date, OLD.expires_at, OLD.notes,
        OLD.initial_services, OLD.initial_materials, OLD.initial_vehicles)
       AND NOT public.fc_has_route_permission('orders_budgets', 'edit') THEN
        RAISE EXCEPTION 'Sem permissão para editar' USING ERRCODE = '42501';
    END IF;

    NEW.updated_at      := v_now;
    NEW.updated_user_id := v_me.user_id;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.fc_orders_budgets_documents_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_me     record;
    v_budget public.orders_budgets%ROWTYPE;
    v_now    timestamp := timezone('America/Sao_Paulo', now());
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT * INTO v_me FROM public.fc_order_budget_user();
    -- A trava impede que o orçamento seja enviado enquanto um anexo entra ou sai.
    SELECT * INTO v_budget FROM public.orders_budgets b WHERE b.id = NEW.budget_id FOR UPDATE;

    IF v_budget.id IS NULL OR v_budget.company_id IS DISTINCT FROM v_me.company_id THEN
        RAISE EXCEPTION 'Orçamento não encontrado.';
    END IF;
    IF v_budget.status <> 'draft' OR v_budget.is_deleted THEN
        RAISE EXCEPTION 'O orçamento não está mais em rascunho.';
    END IF;

    IF TG_OP = 'INSERT' THEN
        NEW.file_path       := format('companies/%s/orders/%s/budgets/%s', v_budget.company_id, v_budget.order_id, v_budget.id);
        NEW.created_at      := v_now;
        NEW.created_user_id := v_me.user_id;
        RETURN NEW;
    END IF;

    NEW.deleted_at      := CASE WHEN NEW.is_deleted THEN v_now END;
    NEW.deleted_user_id := CASE WHEN NEW.is_deleted THEN v_me.user_id END;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_budgets_guard ON public.orders_budgets;
CREATE TRIGGER trg_orders_budgets_guard
    BEFORE INSERT OR UPDATE ON public.orders_budgets
    FOR EACH ROW EXECUTE FUNCTION public.fc_orders_budgets_guard();

DROP TRIGGER IF EXISTS trg_orders_budgets_documents_guard ON public.orders_budgets_documents;
CREATE TRIGGER trg_orders_budgets_documents_guard
    BEFORE INSERT OR UPDATE ON public.orders_budgets_documents
    FOR EACH ROW EXECUTE FUNCTION public.fc_orders_budgets_documents_guard();

-- ── 5) Privilégios e RLS (sem DELETE) ──────────────────────────────────────
ALTER TABLE public.orders_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders_budgets_documents ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.orders_budgets, public.orders_budgets_documents FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.orders_budgets, public.orders_budgets_documents TO service_role;
GRANT SELECT ON TABLE public.orders_budgets, public.orders_budgets_documents TO authenticated;
GRANT INSERT (order_id, description, number, budget_date, expires_at, notes,
              initial_services, initial_materials, initial_vehicles)
    ON public.orders_budgets TO authenticated;
GRANT UPDATE (description, number, budget_date, expires_at, notes,
              initial_services, initial_materials, initial_vehicles, is_deleted)
    ON public.orders_budgets TO authenticated;
GRANT INSERT (budget_id, title, file_path, file_name, original_file_name, file_size_bytes)
    ON public.orders_budgets_documents TO authenticated;
GRANT UPDATE (is_deleted) ON public.orders_budgets_documents TO authenticated;

-- Não filtrar is_deleted aqui: a linha recém-excluída precisa continuar visível
-- para o UPDATE passar. O app filtra na consulta.
DROP POLICY IF EXISTS orders_budgets_select ON public.orders_budgets;
CREATE POLICY orders_budgets_select ON public.orders_budgets
    FOR SELECT TO authenticated
    USING (public.fc_order_budget_can_read(order_id, company_id, status));

DROP POLICY IF EXISTS orders_budgets_insert ON public.orders_budgets;
CREATE POLICY orders_budgets_insert ON public.orders_budgets
    FOR INSERT TO authenticated
    WITH CHECK (public.fc_has_route_permission('orders_budgets', 'create'));

DROP POLICY IF EXISTS orders_budgets_update ON public.orders_budgets;
CREATE POLICY orders_budgets_update ON public.orders_budgets
    FOR UPDATE TO authenticated
    USING (status = 'draft' AND is_deleted = false
           AND company_id = (SELECT me.company_id FROM public.fc_order_budget_user() me)
           AND (public.fc_has_route_permission('orders_budgets', 'edit')
                OR public.fc_has_route_permission('orders_budgets', 'delete')))
    WITH CHECK (status = 'draft'
           AND company_id = (SELECT me.company_id FROM public.fc_order_budget_user() me));

DROP POLICY IF EXISTS orders_budgets_documents_select ON public.orders_budgets_documents;
CREATE POLICY orders_budgets_documents_select ON public.orders_budgets_documents
    FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.orders_budgets b WHERE b.id = budget_id));

DROP POLICY IF EXISTS orders_budgets_documents_insert ON public.orders_budgets_documents;
CREATE POLICY orders_budgets_documents_insert ON public.orders_budgets_documents
    FOR INSERT TO authenticated
    WITH CHECK (public.fc_has_route_permission('orders_budgets', 'create')
                OR public.fc_has_route_permission('orders_budgets', 'edit'));

DROP POLICY IF EXISTS orders_budgets_documents_update ON public.orders_budgets_documents;
CREATE POLICY orders_budgets_documents_update ON public.orders_budgets_documents
    FOR UPDATE TO authenticated
    USING (is_deleted = false
           AND (public.fc_has_route_permission('orders_budgets', 'create')
                OR public.fc_has_route_permission('orders_budgets', 'edit')))
    WITH CHECK (true);

-- ── 6) Passagens de situação ───────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_order_budget_submit(p_budget_id bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_me     record;
    v_budget public.orders_budgets%ROWTYPE;
BEGIN
    SELECT * INTO v_me FROM public.fc_order_budget_user();
    SELECT * INTO v_budget FROM public.orders_budgets b
     WHERE b.id = p_budget_id AND b.is_deleted = false FOR UPDATE;

    IF v_me.user_id IS NULL OR v_budget.id IS NULL
       OR NOT public.fc_order_budget_can_read(v_budget.order_id, v_budget.company_id, v_budget.status) THEN
        RAISE EXCEPTION 'Orçamento não encontrado.';
    END IF;
    IF v_budget.company_id IS DISTINCT FROM v_me.company_id
       OR NOT public.fc_has_route_permission('orders_budgets', 'edit') THEN
        RAISE EXCEPTION 'Sem permissão para enviar este orçamento.' USING ERRCODE = '42501';
    END IF;
    IF v_budget.status <> 'draft' THEN
        RAISE EXCEPTION 'Este orçamento já foi enviado.';
    END IF;
    IF v_budget.initial_total <= 0 THEN
        RAISE EXCEPTION 'Informe ao menos um valor.';
    END IF;

    UPDATE public.orders_budgets
       SET status = 'waiting',
           submitted_at = timezone('America/Sao_Paulo', now()),
           submitted_user_id = v_me.user_id
     WHERE id = p_budget_id;
END;
$$;

/* Trava a linha e confere quem decide e a situação. Uso interno de aprovar e rejeitar. */
CREATE OR REPLACE FUNCTION public.fc_order_budget_lock_for_decision(p_budget_id bigint)
RETURNS public.orders_budgets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_budget public.orders_budgets%ROWTYPE;
BEGIN
    SELECT * INTO v_budget FROM public.orders_budgets b
     WHERE b.id = p_budget_id AND b.is_deleted = false FOR UPDATE;

    IF v_budget.id IS NULL
       OR NOT public.fc_order_budget_can_read(v_budget.order_id, v_budget.company_id, v_budget.status) THEN
        RAISE EXCEPTION 'Orçamento não encontrado.';
    END IF;
    IF NOT public.fc_order_budget_can_decide(v_budget.order_id) THEN
        RAISE EXCEPTION 'Sem permissão para decidir este orçamento.' USING ERRCODE = '42501';
    END IF;
    IF v_budget.status = 'draft' THEN
        RAISE EXCEPTION 'Este orçamento ainda não foi enviado.';
    END IF;
    IF v_budget.status <> 'waiting' THEN
        RAISE EXCEPTION 'Este orçamento já foi decidido.';
    END IF;
    RETURN v_budget;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_order_budget_approve(
    p_budget_id bigint, p_services numeric, p_materials numeric, p_vehicles numeric, p_comments text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_budget    public.orders_budgets%ROWTYPE;
    v_services  numeric(14,2) := round(p_services, 2);
    v_materials numeric(14,2) := round(p_materials, 2);
    v_vehicles  numeric(14,2) := round(p_vehicles, 2);
    v_comments  text := NULLIF(btrim(p_comments), '');
BEGIN
    v_budget := public.fc_order_budget_lock_for_decision(p_budget_id);

    IF v_services IS NULL OR v_materials IS NULL OR v_vehicles IS NULL
       OR LEAST(v_services, v_materials, v_vehicles) < 0
       OR 'NaN' IN (v_services, v_materials, v_vehicles) THEN
        RAISE EXCEPTION 'Valores finais inválidos.';
    END IF;
    IF v_services + v_materials + v_vehicles <= 0 THEN
        RAISE EXCEPTION 'O valor final deve ser maior que zero. Para recusar, use Rejeitar.';
    END IF;
    IF v_comments IS NULL
       AND (v_services, v_materials, v_vehicles)
           IS DISTINCT FROM (v_budget.initial_services, v_budget.initial_materials, v_budget.initial_vehicles) THEN
        RAISE EXCEPTION 'Justifique a diferença entre o valor inicial e o final.';
    END IF;

    UPDATE public.orders_budgets
       SET status = 'approved',
           final_services = v_services,
           final_materials = v_materials,
           final_vehicles = v_vehicles,
           decision_comments = v_comments,
           decided_at = timezone('America/Sao_Paulo', now()),
           decided_user_id = (SELECT me.user_id FROM public.fc_order_budget_user() me)
     WHERE id = p_budget_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_order_budget_reject(p_budget_id bigint, p_comments text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_comments text := NULLIF(btrim(p_comments), '');
BEGIN
    PERFORM public.fc_order_budget_lock_for_decision(p_budget_id);
    IF v_comments IS NULL THEN
        RAISE EXCEPTION 'Informe o motivo da rejeição.';
    END IF;

    UPDATE public.orders_budgets
       SET status = 'rejected',
           decision_comments = v_comments,
           decided_at = timezone('America/Sao_Paulo', now()),
           decided_user_id = (SELECT me.user_id FROM public.fc_order_budget_user() me)
     WHERE id = p_budget_id;
END;
$$;

REVOKE ALL ON FUNCTION
    public.fc_orders_budgets_guard(),
    public.fc_orders_budgets_documents_guard(),
    public.fc_order_budget_lock_for_decision(bigint)
    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION
    public.fc_order_budget_user(),
    public.fc_order_budget_can_decide(bigint),
    public.fc_order_budget_can_read(bigint, bigint, text),
    public.fn_order_budget_submit(bigint),
    public.fn_order_budget_approve(bigint, numeric, numeric, numeric, text),
    public.fn_order_budget_reject(bigint, text)
    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION
    public.fc_order_budget_user(),
    public.fc_order_budget_can_decide(bigint),
    public.fc_order_budget_can_read(bigint, bigint, text),
    public.fn_order_budget_submit(bigint),
    public.fn_order_budget_approve(bigint, numeric, numeric, numeric, text),
    public.fn_order_budget_reject(bigint, text)
    TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência (rodar depois):
--   SELECT tablename, policyname, cmd FROM pg_policies
--    WHERE tablename IN ('orders_budgets', 'orders_budgets_documents') ORDER BY 1, 2;   -- 6 linhas
--   SELECT route_key, parent_id FROM public.cfg_routes WHERE route_key = 'orders_budgets'; -- 1 linha
