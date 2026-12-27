-- Reverte a 20261288_cfg_app_help_guides.sql. Apaga o cadastro dos manuais de uso;
-- os PDFs continuam no R2 (companies/0/help-guides/).
BEGIN;
DROP TABLE IF EXISTS public.cfg_app_help_guides;
DROP FUNCTION IF EXISTS public.fc_help_guides_guard();
DELETE FROM public.cfg_profiles_access
 WHERE route_id IN (SELECT id FROM public.cfg_routes WHERE route_key = 'help_guides');
DELETE FROM public.cfg_routes WHERE route_key = 'help_guides';
NOTIFY pgrst, 'reload schema';
COMMIT;
