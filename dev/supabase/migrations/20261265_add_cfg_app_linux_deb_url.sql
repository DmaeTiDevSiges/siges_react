-- ==============================================================================
-- Migration: 20261265_add_cfg_app_linux_deb_url.sql
-- Link do pacote Linux (.deb), usado pelo botão "Linux" da landing (public/about.html).
--
-- Enquanto NULL, o botão mostra "Em breve" e não é clicável. Depois de publicar o pacote:
--   UPDATE public.cfg_app SET linux_deb_url = 'https://.../siges.deb' WHERE id = 1;
--
-- A leitura por anon já existe (GRANT SELECT na tabela, 20261112_revoke_anon_access.sql).
--
-- Idempotente. Reverter:
--   ALTER TABLE public.cfg_app DROP COLUMN IF EXISTS linux_deb_url;
-- ==============================================================================

ALTER TABLE public.cfg_app
    ADD COLUMN IF NOT EXISTS linux_deb_url text;

COMMENT ON COLUMN public.cfg_app.linux_deb_url IS
    'Link https do pacote Linux (.deb). NULL → a landing mostra "Em breve".';

-- Depois de aplicar, reinicie o serviço rest no Easypanel para a API enxergar a coluna.
-- Conferência:
--   SELECT apk_url, windows_url, linux_deb_url FROM public.cfg_app;
