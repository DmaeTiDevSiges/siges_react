-- ============================================================================
-- Migration: 20261288_cfg_app_help_guides.sql
-- Manuais de uso do SIGES (tela Ajuda e botão "?"): o cadastro sai do código.
-- O PDF fica no R2, em companies/0/help-guides/ (0 = todas as empresas).
-- ANTES de aplicar: os 16 PDFs iniciais já devem estar nessa pasta do R2.
-- Exclusão é lógica (is_deleted): o app não tem DELETE nesta tabela.
-- Aplicar no SQL Editor. Idempotente.
-- Reverter: 20261288_cfg_app_help_guides_DOWN.sql
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.cfg_app_help_guides (
    id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title              varchar(120) NOT NULL CHECK (btrim(title) <> ''),
    description        varchar(200) NOT NULL DEFAULT '',
    topic              varchar(60)  NOT NULL CHECK (btrim(topic) <> ''),
    screens            text[] NOT NULL DEFAULT '{}',
    permission_key     varchar,
    file_path          text NOT NULL,
    file_name          text NOT NULL,
    original_file_name text NOT NULL,
    file_size_bytes    bigint NOT NULL,
    order_index        integer NOT NULL DEFAULT 1000,
    is_available       boolean NOT NULL DEFAULT true,
    is_deleted         boolean NOT NULL DEFAULT false,
    created_at         timestamp without time zone NOT NULL DEFAULT timezone('America/Sao_Paulo', now()),
    created_user_id    bigint,
    updated_at         timestamp without time zone,
    updated_user_id    bigint
);

COMMENT ON COLUMN public.cfg_app_help_guides.screens IS 'Telas em que o "?" do topo abre este manual';
COMMENT ON COLUMN public.cfg_app_help_guides.permission_key IS 'route_key: só vê quem pode criar nesta rota. NULL = todos. Filtro do app, não da RLS';

-- ── Rota de permissão do cadastro ──────────────────────────────────────────
SELECT setval(
    pg_get_serial_sequence('public.cfg_routes', 'id'),
    GREATEST(
        (SELECT COALESCE(MAX(id), 1) FROM public.cfg_routes),
        (SELECT last_value FROM public.cfg_routes_id_seq)
    )
);

INSERT INTO public.cfg_routes (route_key, route_path, description, icon, parent_id, order_index, is_available)
VALUES ('help_guides', '/settings/help-guides', 'Manuais de uso (tela Ajuda)', 'help',
        (SELECT id FROM public.cfg_routes WHERE route_key = 'settings'), 32, true)
ON CONFLICT (route_key) DO NOTHING;

-- ── Gatilho: separa editar de excluir e preenche a autoria ─────────────────
CREATE OR REPLACE FUNCTION public.fc_help_guides_guard()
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
        RETURN NEW;
    END IF;

    IF NEW.is_deleted IS DISTINCT FROM OLD.is_deleted
       AND NOT public.fc_has_route_permission('help_guides', 'delete') THEN
        RAISE EXCEPTION 'Sem permissão para excluir' USING ERRCODE = '42501';
    END IF;

    IF (NEW.title, NEW.description, NEW.topic, NEW.screens, NEW.permission_key, NEW.file_path, NEW.file_name,
        NEW.original_file_name, NEW.file_size_bytes, NEW.order_index, NEW.is_available)
       IS DISTINCT FROM
       (OLD.title, OLD.description, OLD.topic, OLD.screens, OLD.permission_key, OLD.file_path, OLD.file_name,
        OLD.original_file_name, OLD.file_size_bytes, OLD.order_index, OLD.is_available)
       AND NOT public.fc_has_route_permission('help_guides', 'edit') THEN
        RAISE EXCEPTION 'Sem permissão para editar' USING ERRCODE = '42501';
    END IF;

    NEW.created_at      := OLD.created_at;
    NEW.created_user_id := OLD.created_user_id;
    NEW.updated_at      := v_now;
    NEW.updated_user_id := v_user_id;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fc_help_guides_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_help_guides_guard ON public.cfg_app_help_guides;
CREATE TRIGGER trg_help_guides_guard
    BEFORE INSERT OR UPDATE ON public.cfg_app_help_guides
    FOR EACH ROW EXECUTE FUNCTION public.fc_help_guides_guard();

-- ── RLS e privilégios (sem DELETE) ─────────────────────────────────────────
ALTER TABLE public.cfg_app_help_guides ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.cfg_app_help_guides FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.cfg_app_help_guides TO authenticated;
GRANT ALL ON TABLE public.cfg_app_help_guides TO service_role;

DROP POLICY IF EXISTS help_guides_select ON public.cfg_app_help_guides;
CREATE POLICY help_guides_select ON public.cfg_app_help_guides
    FOR SELECT TO authenticated
    USING (true);

DROP POLICY IF EXISTS help_guides_insert ON public.cfg_app_help_guides;
CREATE POLICY help_guides_insert ON public.cfg_app_help_guides
    FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.fc_has_route_permission('help_guides', 'create')) AND is_deleted = false);

DROP POLICY IF EXISTS help_guides_update ON public.cfg_app_help_guides;
CREATE POLICY help_guides_update ON public.cfg_app_help_guides
    FOR UPDATE TO authenticated
    USING ((SELECT public.fc_has_route_permission('help_guides', 'edit'))
           OR (SELECT public.fc_has_route_permission('help_guides', 'delete')))
    WITH CHECK ((SELECT public.fc_has_route_permission('help_guides', 'edit'))
                OR (SELECT public.fc_has_route_permission('help_guides', 'delete')));

-- ── Carga inicial: só com a tabela vazia (não recria o que for excluído) ───
INSERT INTO public.cfg_app_help_guides
       (title, description, topic, screens, permission_key, file_path, file_name, original_file_name, file_size_bytes, order_index)
SELECT g.title, g.description, g.topic, g.screens::text[], g.permission_key,
       'companies/0/help-guides', g.file_name, g.file_name, g.file_size_bytes, g.order_index
  FROM (VALUES
    ('Da SS à OS', 'Criar a SS, gerar a OS, autorizar, agendar e cancelar', 'SS e OS', '{service-request-create}', NULL, 'service-request-to-order.pdf', 851504, 10),
    ('Cronograma', 'O ano das OS, por unidade e por semana', 'SS e OS', '{}', NULL, 'schedule.pdf', 426771, 20),
    ('Orçamentos', 'Do rascunho à decisão', 'SS e OS', '{}', NULL, 'budgets.pdf', 616241, 30),
    ('Custo de transporte', 'De onde vem o valor do transporte na OS', 'SS e OS', '{}', NULL, 'transport-cost.pdf', 463354, 40),
    ('Iniciar e encerrar a visita', 'Do Meu Painel ao envio para revisão', 'Visitas', '{dashboard,order-visit-execute}', NULL, 'start-and-finish-visit.pdf', 701018, 50),
    ('Relatório do Ativo', 'Atividades, leituras, materiais e fotos', 'Visitas', '{}', NULL, 'asset-report.pdf', 499803, 60),
    ('Modo offline', 'Trabalhar sem internet no celular', 'Visitas', '{}', NULL, 'offline-mode.pdf', 354499, 70),
    ('Compra direta de materiais', 'Da nota fiscal à entrada no estoque', 'Compras e serviços', '{}', NULL, 'direct-purchase.pdf', 558619, 80),
    ('Compra com autorização', 'Solicitar, autorizar e dar entrada', 'Compras e serviços', '{}', NULL, 'purchase-with-authorization.pdf', 431031, 90),
    ('Serviços de terceiros', 'Nota do prestador e associação às visitas', 'Compras e serviços', '{}', NULL, 'third-party-services.pdf', 418443, 100),
    ('Criar setor e posição', 'Cadastrar e incluir na unidade', 'Unidades', '{unit-details}', 'units_assets_tags', 'unit-sector-and-position.pdf', 482215, 110),
    ('Histórico de disponibilidade', 'A disponibilidade dia a dia', 'Unidades', '{}', NULL, 'availability-history.pdf', 554135, 120),
    ('Meu Painel', 'Serviços, visitas e abastecimentos da equipe', 'Painéis', '{}', NULL, 'my-dashboard.pdf', 483498, 130),
    ('Painel de OS''s', 'O mais urgente primeiro, lista e filtros', 'Painéis', '{}', NULL, 'orders-dashboard.pdf', 605227, 140),
    ('Painel de Visitas', 'Etapas, valores e gráficos', 'Painéis', '{}', NULL, 'visits-dashboard.pdf', 624344, 150),
    ('Avisos', 'Publicar, repetir e enviar ao WhatsApp', 'Avisos', '{}', NULL, 'app-notices.pdf', 458109, 160)
  ) AS g (title, description, topic, screens, permission_key, file_name, file_size_bytes, order_index)
 WHERE NOT EXISTS (SELECT 1 FROM public.cfg_app_help_guides);

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência: manuais = 16, com_tela = 3, restritos = 1, rota = 1, regras = 3
SELECT (SELECT count(*) FROM public.cfg_app_help_guides WHERE NOT is_deleted)                          AS manuais,
       (SELECT count(*) FROM public.cfg_app_help_guides WHERE screens <> '{}' AND NOT is_deleted)      AS com_tela,
       (SELECT count(*) FROM public.cfg_app_help_guides WHERE permission_key IS NOT NULL AND NOT is_deleted) AS restritos,
       (SELECT count(*) FROM public.cfg_routes WHERE route_key = 'help_guides')                    AS rota,
       (SELECT count(*) FROM pg_policies WHERE tablename = 'cfg_app_help_guides')                      AS regras;
