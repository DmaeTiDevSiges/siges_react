-- ==============================================================================
-- Migration: 20261229_materials_lowest_free_id.sql
-- Material novo volta a ocupar o menor id livre. Aplicar no SQL Editor. Idempotente.
--
-- Causa: a 20260926 só procurava lacuna quando o número da sequência já estava
-- ocupado; a 20261009 (resync de sequências) avançou materials_id_seq até o
-- MAX(id) (~991 milhões) e desde então todo material novo recebe id alto.
--
-- Correção: materials.id deixa de ter sequência (um novo resync não a afeta) e o
-- gatilho atribui o menor id >= 1 sem material e sem histórico apontando para
-- ele. Id informado explicitamente e livre continua respeitado. Nenhum id
-- existente é renumerado. Material inativo/excluído pelo app continua ocupando.
-- Reverter: 20261229_materials_lowest_free_id_DOWN.sql
-- ==============================================================================
BEGIN;

-- Histórico sem FK: consultado a cada candidato.
CREATE INDEX IF NOT EXISTS idx_assets_materials_material_id ON public.assets_materials (material_id);
CREATE INDEX IF NOT EXISTS idx_ovam_material_id ON public.orders_visits_assets_materials (material_id);
CREATE INDEX IF NOT EXISTS idx_materials_purchases_material_id ON public.materials_purchases (material_id);
CREATE INDEX IF NOT EXISTS idx_users_notifications_material_id
    ON public.users_notifications (material_id) WHERE material_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.fc_materials_first_free_id()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_from bigint := 1;
    v_id bigint;
BEGIN
    IF NEW.id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.materials m WHERE m.id = NEW.id) THEN
        RETURN NEW;
    END IF;

    -- Serializa: dois inserts não escolhem o mesmo id.
    PERFORM pg_advisory_xact_lock(20260926);

    LOOP
        IF NOT EXISTS (SELECT 1 FROM public.materials m WHERE m.id = v_from) THEN
            v_id := v_from;
        ELSE
            -- fim do primeiro bloco contínuo a partir de v_from
            SELECT m.id + 1 INTO v_id
              FROM public.materials m
             WHERE m.id >= v_from
               AND NOT EXISTS (SELECT 1 FROM public.materials x WHERE x.id = m.id + 1)
             ORDER BY m.id
             LIMIT 1;
        END IF;
        EXIT WHEN NOT (
               EXISTS (SELECT 1 FROM public.assets_materials WHERE material_id = v_id)
            OR EXISTS (SELECT 1 FROM public.orders_visits_assets_materials WHERE material_id = v_id)
            OR EXISTS (SELECT 1 FROM public.materials_purchases WHERE material_id = v_id)
            OR EXISTS (SELECT 1 FROM public.users_notifications WHERE material_id = v_id));
        v_from := v_id + 1;
    END LOOP;

    NEW.id := v_id;
    RETURN NEW;
END $$;

ALTER TABLE public.materials ALTER COLUMN id DROP IDENTITY IF EXISTS;
ALTER TABLE public.materials ALTER COLUMN id DROP DEFAULT;

DROP TRIGGER IF EXISTS trg_materials_first_free_id ON public.materials;
CREATE TRIGGER trg_materials_first_free_id BEFORE INSERT ON public.materials
    FOR EACH ROW EXECUTE FUNCTION public.fc_materials_first_free_id();

NOTIFY pgrst, 'reload schema';
COMMIT;
