-- Reverte a 20261234: recria o índice duplicado criado pela 20261229.
CREATE INDEX IF NOT EXISTS idx_materials_purchases_material_id ON public.materials_purchases (material_id);
