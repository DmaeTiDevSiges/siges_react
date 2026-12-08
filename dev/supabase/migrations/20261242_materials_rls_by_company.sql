-- Gravação em materials e warehouses_materials só na empresa do usuário
-- (materials.provider_company_id). Super admin grava em qualquer empresa.
-- A leitura continua liberada a autenticados (consulta, OS e visitas).
--
-- Não afeta as funções SECURITY DEFINER (nota, ajuste, consumo, conclusão de compra)
-- nem o service_role.
--
-- Material sem provider_company_id e usuário sem empresa passam a não gravar
-- (exceto super admin). Para conferir antes:
--   SELECT count(*) FROM public.materials WHERE provider_company_id IS NULL AND NOT COALESCE(is_deleted, false);

BEGIN;

CREATE OR REPLACE FUNCTION public.fc_materials_can_write(p_company_id bigint)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    SELECT EXISTS (SELECT 1 FROM public.users u
                    WHERE u.uuid = auth.uid()
                      AND (u.is_admin_super OR u.company_id = p_company_id));
$$;
REVOKE ALL ON FUNCTION public.fc_materials_can_write(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fc_materials_can_write(bigint) TO authenticated;

-- Políticas permissivas se somam: qualquer uma antiga que sobrasse anularia as novas.
DO $$
DECLARE r record;
BEGIN
    FOR r IN SELECT policyname, tablename FROM pg_policies
              WHERE schemaname = 'public' AND tablename IN ('materials', 'warehouses_materials')
    LOOP
        EXECUTE format('DROP POLICY %I ON public.%I', r.policyname, r.tablename);
    END LOOP;
END $$;

ALTER TABLE public.materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.warehouses_materials ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Materials: view" ON public.materials FOR SELECT TO authenticated USING (true);
CREATE POLICY "Materials: insert" ON public.materials FOR INSERT TO authenticated
    WITH CHECK (public.fc_materials_can_write(provider_company_id));
CREATE POLICY "Materials: update" ON public.materials FOR UPDATE TO authenticated
    USING (public.fc_materials_can_write(provider_company_id))
    WITH CHECK (public.fc_materials_can_write(provider_company_id));
CREATE POLICY "Materials: delete" ON public.materials FOR DELETE TO authenticated
    USING (public.fc_materials_can_write(provider_company_id));

CREATE POLICY "Warehouse materials: view" ON public.warehouses_materials FOR SELECT TO authenticated USING (true);
CREATE POLICY "Warehouse materials: insert" ON public.warehouses_materials FOR INSERT TO authenticated
    WITH CHECK (EXISTS (SELECT 1 FROM public.materials m
                         WHERE m.id = material_id AND public.fc_materials_can_write(m.provider_company_id)));
CREATE POLICY "Warehouse materials: update" ON public.warehouses_materials FOR UPDATE TO authenticated
    USING (EXISTS (SELECT 1 FROM public.materials m
                    WHERE m.id = material_id AND public.fc_materials_can_write(m.provider_company_id)))
    WITH CHECK (EXISTS (SELECT 1 FROM public.materials m
                         WHERE m.id = material_id AND public.fc_materials_can_write(m.provider_company_id)));
CREATE POLICY "Warehouse materials: delete" ON public.warehouses_materials FOR DELETE TO authenticated
    USING (EXISTS (SELECT 1 FROM public.materials m
                    WHERE m.id = material_id AND public.fc_materials_can_write(m.provider_company_id)));

COMMIT;
