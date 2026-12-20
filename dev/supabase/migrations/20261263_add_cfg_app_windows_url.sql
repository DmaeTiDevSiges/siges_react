-- ==============================================================================
-- Migration: 20261263_add_cfg_app_windows_url.sql
-- Link do instalador Windows, usado pelo botão "Windows" da landing (public/about.html).
--
-- Enquanto NULL, o botão não aparece. Depois de publicar o instalador:
--   UPDATE public.cfg_app SET windows_url = 'https://.../SIGES-Setup.exe' WHERE id = 1;
--
-- A leitura por anon já existe (GRANT SELECT na tabela, 20261112_revoke_anon_access.sql).
--
-- Idempotente. Reverter:
--   ALTER TABLE public.cfg_app DROP COLUMN IF EXISTS windows_url;
-- ==============================================================================

ALTER TABLE public.cfg_app
    ADD COLUMN IF NOT EXISTS windows_url text;

COMMENT ON COLUMN public.cfg_app.windows_url IS
    'Link https do instalador Windows. Preenchido → a landing mostra o botão "Windows".';

-- Depois de aplicar, reinicie o serviço rest no Easypanel para a API enxergar a coluna.
-- Conferência:
--   SELECT apk_url, new_apk_url, windows_url FROM public.cfg_app;
