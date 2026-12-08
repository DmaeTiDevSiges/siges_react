BEGIN;

DROP POLICY IF EXISTS "Materials: view" ON public.materials;
DROP POLICY IF EXISTS "Materials: insert" ON public.materials;
DROP POLICY IF EXISTS "Materials: update" ON public.materials;
DROP POLICY IF EXISTS "Materials: delete" ON public.materials;
DROP POLICY IF EXISTS "Warehouse materials: view" ON public.warehouses_materials;
DROP POLICY IF EXISTS "Warehouse materials: insert" ON public.warehouses_materials;
DROP POLICY IF EXISTS "Warehouse materials: update" ON public.warehouses_materials;
DROP POLICY IF EXISTS "Warehouse materials: delete" ON public.warehouses_materials;

CREATE POLICY "Universal Access" ON public.materials USING (true) WITH CHECK (true);
CREATE POLICY "Universal Access" ON public.warehouses_materials USING (true) WITH CHECK (true);

DROP FUNCTION IF EXISTS public.fc_materials_can_write(bigint);

COMMIT;
