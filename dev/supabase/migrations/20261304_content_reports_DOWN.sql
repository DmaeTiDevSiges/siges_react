-- ============================================================================
-- Reverte a 20261304. ATENÇÃO: apaga as denúncias já registradas.
-- Os avisos já enviados continuam no sininho.
-- ============================================================================
BEGIN;
DROP FUNCTION IF EXISTS public.fn_content_report_chat(bigint, text, text);
DROP FUNCTION IF EXISTS public.fn_content_report_ai(bigint, text, text, text);
DROP FUNCTION IF EXISTS public.fn_content_report_save(text, bigint, bigint, bigint, text, text, text);
DROP TABLE IF EXISTS public.content_reports;
COMMIT;

NOTIFY pgrst, 'reload schema';
