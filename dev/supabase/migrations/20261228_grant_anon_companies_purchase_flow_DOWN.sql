-- Reverter volta a quebrar a lista de empresas do login enquanto a v_companies
-- expuser purchase_flow.
BEGIN;
REVOKE SELECT (purchase_flow) ON public.cfg_companies FROM anon;
NOTIFY pgrst, 'reload schema';
COMMIT;
