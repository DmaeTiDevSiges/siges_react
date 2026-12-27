-- ==============================================================================
-- Migration: 20261291_users_mobile_verification.sql
-- Verificação do celular por código enviado ao WhatsApp.
--
-- 1. O app chama fn_mobile_verification_request e recebe só um identificador.
-- 2. O app passa o identificador ao n8n (SigesMobileVerification), que chama _claim.
--    O código nasce aí: vai na mensagem e fica guardado só como hash.
-- 3. O n8n envia e informa o resultado em _finish.
-- 4. A pessoa, ou o administrador da empresa, confirma em _confirm.
--
-- Verificado = há linha em users_mobile_verifications com o número atual do cadastro.
-- Trocar o número em qualquer tela desfaz a verificação. Vários usuários podem ter o
-- mesmo número. O cadastro só recebe o número novo na confirmação.
--
-- Requer 20261113 (fn_users_caller). Aplicar manualmente no SQL Editor. Idempotente.
-- Sozinha, não envia nada.
-- Testar: 20261291_users_mobile_verification_TESTE.sql
-- Reverter: 20261291_users_mobile_verification_DOWN.sql
-- Spec: docs/superpowers/specs/2026-12-27-revisao-periodica-usuarios-design.md
-- ==============================================================================

BEGIN;

DO $$
BEGIN
    IF to_regprocedure('public.fn_users_caller()') IS NULL THEN
        RAISE EXCEPTION 'Estrutura base ausente: fn_users_caller (20261113).';
    END IF;
END $$;

-- ── 1) Tabelas (o app só acessa pelas funções) ───────────────────────────────
CREATE TABLE IF NOT EXISTS public.users_mobile_verifications (
    user_id       bigint PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
    mobile_digits text NOT NULL,
    whatsapp_jid  text NOT NULL,
    verified_at   timestamp without time zone NOT NULL,
    verified_by   bigint NOT NULL,
    is_self       boolean NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_users_mobile_verifications_digits
    ON public.users_mobile_verifications (mobile_digits);

CREATE TABLE IF NOT EXISTS public.users_mobile_verification_requests (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       bigint NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    requested_by  bigint NOT NULL,
    mobile_digits text NOT NULL,
    whatsapp_jid  text,
    code_hash     text,
    status        text NOT NULL DEFAULT 'PENDING'
                  CHECK (status IN ('PENDING', 'SENDING', 'SENT', 'NO_WHATSAPP', 'FAILED', 'CONFIRMED', 'REPLACED')),
    attempts      integer NOT NULL DEFAULT 0,
    created_at    timestamp without time zone NOT NULL DEFAULT timezone('America/Sao_Paulo', now()),
    claimed_at    timestamp without time zone,
    expires_at    timestamp without time zone
);
CREATE INDEX IF NOT EXISTS idx_users_mobile_verif_req_user
    ON public.users_mobile_verification_requests (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_users_mobile_verif_req_digits
    ON public.users_mobile_verification_requests (mobile_digits, created_at DESC);

ALTER TABLE public.users_mobile_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users_mobile_verification_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.users_mobile_verifications FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.users_mobile_verification_requests FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE public.users_mobile_verifications IS
    'Celular comprovado por código no WhatsApp. Vale enquanto mobile_digits for o número atual do cadastro.';
COMMENT ON COLUMN public.users_mobile_verifications.is_self IS
    'true = a própria pessoa digitou o código; false = um administrador digitou.';
COMMENT ON COLUMN public.users_mobile_verification_requests.claimed_at IS
    'Quando o n8n pegou o pedido. Só estes contam nos limites de envio.';

-- ── 2) Auxiliares ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_mobile_digits(p_mobile text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
    SELECT CASE WHEN d ~ '^55[0-9]{10,11}$' THEN substr(d, 3) ELSE d END
      FROM (SELECT regexp_replace(COALESCE(p_mobile, ''), '\D', '', 'g') AS d) x;
$$;

-- A própria pessoa, administrador da mesma empresa (a da equipe) ou super administrador.
CREATE OR REPLACE FUNCTION public.fn_mobile_verification_can_manage(p_user_id bigint)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1
          FROM public.fn_users_caller() c
          JOIN public.users u ON u.id = p_user_id
          LEFT JOIN public.cfg_teams t ON t.id = u.team_id
         WHERE auth.uid() IS NOT NULL
           AND (c.user_id = u.id
                OR c.is_admin_super
                OR (c.is_admin AND c.company_id = COALESCE(t.company_id, u.company_id))));
$$;

-- ── 3) Pedido (app) ──────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_mobile_verification_request(p_user_id bigint, p_mobile text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_now    timestamp := timezone('America/Sao_Paulo', now());
    v_digits text := public.fn_mobile_digits(p_mobile);
    v_id     uuid;
BEGIN
    IF NOT public.fn_mobile_verification_can_manage(p_user_id) THEN
        RAISE EXCEPTION 'Você não pode verificar o celular deste usuário.' USING ERRCODE = '42501';
    END IF;
    IF v_digits !~ '^[1-9][0-9]{9,10}$' THEN
        RAISE EXCEPTION 'Informe o celular com DDD.' USING ERRCODE = '22023';
    END IF;

    -- Dois toques ao mesmo tempo não furam os limites.
    PERFORM pg_advisory_xact_lock(hashtextextended('mobile_verification:user:' || p_user_id, 0));
    PERFORM pg_advisory_xact_lock(hashtextextended('mobile_verification:mobile:' || v_digits, 0));

    IF EXISTS (SELECT 1 FROM public.users_mobile_verification_requests q
                WHERE q.user_id = p_user_id AND q.claimed_at > v_now - interval '1 minute'
                  AND q.status NOT IN ('FAILED', 'NO_WHATSAPP')) THEN
        RAISE EXCEPTION 'Aguarde 1 minuto para enviar outro código.' USING ERRCODE = 'P0001';
    END IF;
    IF (SELECT count(*) FROM public.users_mobile_verification_requests q
         WHERE q.user_id = p_user_id AND q.claimed_at >= date_trunc('day', v_now) AND q.status <> 'FAILED') >= 5 THEN
        RAISE EXCEPTION 'Limite de 5 códigos por dia atingido para esta pessoa. Tente amanhã.' USING ERRCODE = 'P0001';
    END IF;
    IF (SELECT count(*) FROM public.users_mobile_verification_requests q
         WHERE q.mobile_digits = v_digits AND q.claimed_at >= date_trunc('day', v_now) AND q.status <> 'FAILED') >= 20 THEN
        RAISE EXCEPTION 'Limite de 20 códigos por dia atingido para este número. Tente amanhã.' USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.users_mobile_verification_requests q
       SET status = 'REPLACED'
     WHERE q.user_id = p_user_id AND q.status IN ('PENDING', 'SENDING', 'SENT');

    INSERT INTO public.users_mobile_verification_requests (user_id, requested_by, mobile_digits, created_at)
    SELECT p_user_id, c.user_id, v_digits, v_now FROM public.fn_users_caller() c
    RETURNING id INTO v_id;
    RETURN v_id;
END;
$$;

-- ── 4) Envio (n8n) ───────────────────────────────────────────────────────────
-- Gera o código e devolve a mensagem uma única vez por pedido.
CREATE OR REPLACE FUNCTION public.fn_mobile_verification_claim(p_request_id uuid)
RETURNS TABLE(request_id uuid, number text, msg text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_now  timestamp := timezone('America/Sao_Paulo', now());
    -- 32 bits aleatórios do início de um uuid v4.
    v_code text := lpad(((('x' || left(gen_random_uuid()::text, 8))::bit(32)::bigint) % 1000000)::text, 6, '0');
    v_user   bigint;
    v_digits text;
BEGIN
    SELECT q.user_id, q.mobile_digits INTO v_user, v_digits
      FROM public.users_mobile_verification_requests q WHERE q.id = p_request_id;
    IF NOT FOUND THEN
        RETURN;
    END IF;

    -- Mesmas travas do pedido: o limite por número vale também para pedidos acumulados.
    PERFORM pg_advisory_xact_lock(hashtextextended('mobile_verification:user:' || v_user, 0));
    PERFORM pg_advisory_xact_lock(hashtextextended('mobile_verification:mobile:' || v_digits, 0));
    IF (SELECT count(*) FROM public.users_mobile_verification_requests q
         WHERE q.mobile_digits = v_digits AND q.claimed_at >= date_trunc('day', v_now) AND q.status <> 'FAILED') >= 20 THEN
        UPDATE public.users_mobile_verification_requests q SET status = 'FAILED'
         WHERE q.id = p_request_id AND q.status = 'PENDING';
        RETURN;
    END IF;

    RETURN QUERY
    WITH taken AS (
        UPDATE public.users_mobile_verification_requests q
           SET status = 'SENDING',
               claimed_at = v_now,
               expires_at = v_now + interval '10 minutes',
               code_hash = encode(sha256(convert_to(q.id::text || ':' || v_code, 'UTF8')), 'hex')
         WHERE q.id = p_request_id
           AND q.status = 'PENDING'
           AND q.created_at > v_now - interval '2 minutes'
        RETURNING q.id, q.user_id, q.mobile_digits
    )
    SELECT k.id, '55' || k.mobile_digits,
           format('SIGES: o código de verificação de %s é %s. Vale por 10 minutos. Informe-o somente no SIGES ou ao administrador da sua empresa.',
                  COALESCE(NULLIF(u.name_short, ''), NULLIF(u.name_full, ''), 'usuário'), v_code)
      FROM taken k JOIN public.users u ON u.id = k.user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_mobile_verification_finish(p_request_id uuid, p_status text, p_jid text)
RETURNS TABLE(status text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF p_status IS NULL OR p_status NOT IN ('SENT', 'NO_WHATSAPP', 'FAILED') THEN
        RAISE EXCEPTION 'Situação inválida: %', p_status USING ERRCODE = '22023';
    END IF;
    RETURN QUERY
    UPDATE public.users_mobile_verification_requests q
       SET status = CASE WHEN p_status = 'SENT' AND COALESCE(p_jid, '') = '' THEN 'FAILED' ELSE p_status END,
           whatsapp_jid = NULLIF(p_jid, '')
     WHERE q.id = p_request_id AND q.status = 'SENDING'
    RETURNING q.status;
END;
$$;

-- ── 5) Confirmação (app) ─────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_mobile_verification_confirm(p_request_id uuid, p_code text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_now    timestamp := timezone('America/Sao_Paulo', now());
    v_req    public.users_mobile_verification_requests%ROWTYPE;
    v_caller bigint;
    v_mask   text;
BEGIN
    SELECT * INTO v_req FROM public.users_mobile_verification_requests q WHERE q.id = p_request_id FOR UPDATE;
    IF NOT FOUND OR NOT public.fn_mobile_verification_can_manage(v_req.user_id) THEN
        RAISE EXCEPTION 'Você não pode confirmar este código.' USING ERRCODE = '42501';
    END IF;

    IF v_req.status <> 'SENT' OR v_req.expires_at <= v_now THEN
        RETURN 'EXPIRED';
    END IF;
    IF v_req.attempts >= 5 THEN
        RETURN 'LOCKED';
    END IF;
    IF v_req.code_hash IS DISTINCT FROM
       encode(sha256(convert_to(v_req.id::text || ':' || COALESCE(p_code, ''), 'UTF8')), 'hex') THEN
        UPDATE public.users_mobile_verification_requests q SET attempts = q.attempts + 1 WHERE q.id = v_req.id;
        RETURN CASE WHEN v_req.attempts + 1 >= 5 THEN 'LOCKED' ELSE 'WRONG' END;
    END IF;

    SELECT c.user_id INTO v_caller FROM public.fn_users_caller() c;
    UPDATE public.users_mobile_verification_requests q SET status = 'CONFIRMED' WHERE q.id = v_req.id;

    -- Antes do cadastro: o gatilho de users lê esta linha.
    INSERT INTO public.users_mobile_verifications AS v
           (user_id, mobile_digits, whatsapp_jid, verified_at, verified_by, is_self)
    VALUES (v_req.user_id, v_req.mobile_digits, v_req.whatsapp_jid, v_now, v_caller, v_caller = v_req.user_id)
    ON CONFLICT (user_id) DO UPDATE
       SET mobile_digits = EXCLUDED.mobile_digits, whatsapp_jid = EXCLUDED.whatsapp_jid,
           verified_at = EXCLUDED.verified_at, verified_by = EXCLUDED.verified_by, is_self = EXCLUDED.is_self;

    v_mask := regexp_replace(v_req.mobile_digits, '^(\d{2})(\d{4,5})(\d{4})$', '(\1) \2-\3');
    UPDATE public.users u
       SET mobile = v_req.mobile_digits,
           phone = v_mask,
           mobile_full = '55' || v_req.mobile_digits,
           mobile_mask = v_mask,
           mobile_whatsapp = v_req.whatsapp_jid
     WHERE u.id = v_req.user_id;
    RETURN 'OK';
END;
$$;

-- ── 6) Situação (app) ────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_mobile_verification_status(p_user_id bigint)
RETURNS TABLE(
    is_verified boolean, verified_at timestamp without time zone, is_self boolean, shared_with text[],
    pending_request_id uuid, pending_mobile text, pending_expires_at timestamp without time zone
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
    v_now      timestamp := timezone('America/Sao_Paulo', now());
    v_is_admin boolean;
BEGIN
    IF NOT public.fn_mobile_verification_can_manage(p_user_id) THEN
        RAISE EXCEPTION 'Você não pode ver a verificação deste usuário.' USING ERRCODE = '42501';
    END IF;
    SELECT c.is_admin OR c.is_admin_super INTO v_is_admin FROM public.fn_users_caller() c;

    RETURN QUERY
    SELECT v.user_id IS NOT NULL, v.verified_at, COALESCE(v.is_self, false),
           COALESCE((SELECT array_agg(COALESCE(NULLIF(o.name_short, ''), o.name_full)::text ORDER BY o.name_short)
                       FROM public.users_mobile_verifications ov
                       JOIN public.users o ON o.id = ov.user_id
                      WHERE v_is_admin AND ov.user_id <> u.id AND o.status_id = 2
                        AND ov.mobile_digits = public.fn_mobile_digits(u.mobile)
                        AND ov.mobile_digits = public.fn_mobile_digits(o.mobile)), '{}'::text[]),
           p.id, p.mobile_digits, p.expires_at
      FROM public.users u
      LEFT JOIN public.users_mobile_verifications v
             ON v.user_id = u.id AND v.mobile_digits = public.fn_mobile_digits(u.mobile)
      LEFT JOIN LATERAL (
            SELECT q.id, q.mobile_digits, q.expires_at
              FROM public.users_mobile_verification_requests q
             WHERE q.user_id = u.id AND q.status = 'SENT' AND q.expires_at > v_now AND q.attempts < 5
             ORDER BY q.created_at DESC LIMIT 1) p ON true
     WHERE u.id = p_user_id;
END;
$$;

-- ── 7) Cadastro salvo: endereço verificado vale sobre o calculado; número trocado desfaz
CREATE OR REPLACE FUNCTION public.fn_users_keep_verified_whatsapp()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_jid text;
BEGIN
    -- Número trocado perde a verificação de vez: voltar ao antigo pede código novo.
    -- Na confirmação a linha já tem o número novo e fica.
    DELETE FROM public.users_mobile_verifications v
     WHERE v.user_id = NEW.id AND v.mobile_digits <> public.fn_mobile_digits(NEW.mobile);

    SELECT v.whatsapp_jid INTO v_jid
      FROM public.users_mobile_verifications v
     WHERE v.user_id = NEW.id AND v.mobile_digits = public.fn_mobile_digits(NEW.mobile);
    IF v_jid IS NOT NULL THEN
        NEW.mobile_whatsapp := v_jid;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_users_keep_verified_whatsapp ON public.users;
CREATE TRIGGER trg_users_keep_verified_whatsapp
    BEFORE UPDATE OF mobile, mobile_whatsapp ON public.users
    FOR EACH ROW EXECUTE FUNCTION public.fn_users_keep_verified_whatsapp();

-- ── 8) Permissões ────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.fn_mobile_digits(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_mobile_verification_can_manage(bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_users_keep_verified_whatsapp() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_mobile_verification_request(bigint, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_mobile_verification_confirm(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_mobile_verification_status(bigint) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_mobile_verification_claim(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_mobile_verification_finish(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_mobile_verification_request(bigint, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.fn_mobile_verification_confirm(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.fn_mobile_verification_status(bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.fn_mobile_verification_claim(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_mobile_verification_finish(uuid, text, text) TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
