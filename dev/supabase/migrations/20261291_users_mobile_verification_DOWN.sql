-- Reverte 20261291_users_mobile_verification.sql.
-- ANTES: desative o fluxo SigesMobileVerification no n8n.
-- ATENÇÃO: perde quem já verificou o celular. Os números confirmados continuam no cadastro.
BEGIN;
DROP TRIGGER IF EXISTS trg_users_keep_verified_whatsapp ON public.users;
DROP FUNCTION IF EXISTS public.fn_users_keep_verified_whatsapp();
DROP FUNCTION IF EXISTS public.fn_mobile_verification_status(bigint);
DROP FUNCTION IF EXISTS public.fn_mobile_verification_confirm(uuid, text);
DROP FUNCTION IF EXISTS public.fn_mobile_verification_finish(uuid, text, text);
DROP FUNCTION IF EXISTS public.fn_mobile_verification_claim(uuid);
DROP FUNCTION IF EXISTS public.fn_mobile_verification_request(bigint, text);
DROP FUNCTION IF EXISTS public.fn_mobile_verification_can_manage(bigint);
DROP TABLE IF EXISTS public.users_mobile_verification_requests;
DROP TABLE IF EXISTS public.users_mobile_verifications;
DROP FUNCTION IF EXISTS public.fn_mobile_digits(text);
COMMIT;
NOTIFY pgrst, 'reload schema';
