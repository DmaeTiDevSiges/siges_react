-- Reverte a 20261297: devolve modelo e nº de série anteriores, exceto nos ativos
-- em que o valor foi alterado depois.
BEGIN;

UPDATE public.assets a SET model = b.old_value
  FROM public.assets_model_serial_backup_20261297 b
 WHERE b.asset_id = a.id AND b.field_key = 'model' AND a.model = b.new_value;
UPDATE public.assets a SET serial = b.old_value
  FROM public.assets_model_serial_backup_20261297 b
 WHERE b.asset_id = a.id AND b.field_key = 'serial' AND a.serial = b.new_value;

DROP TABLE public.assets_model_serial_backup_20261297;

COMMIT;
