-- ============================================================================
-- Migration: 20261319_community_unit_photo.sql
-- Depende de: 20261308 (Comunidade) e 20261310 (canal community)
--
-- A publicação feita pela divulgação de serviço passa a trazer a foto da unidade atendida.
-- A unidade vem do ativo ligado em marketing_posts: vale também para as publicações antigas.
--
-- Aplicar manualmente no SQL Editor. Idempotente.
-- Reverter: 20261319_community_unit_photo_DOWN.sql · Teste: 20261319_community_unit_photo_TESTE.sql
-- ============================================================================

BEGIN;

CREATE INDEX IF NOT EXISTS idx_marketing_posts_published_url
    ON public.marketing_posts (published_url) WHERE channel = 'community' AND NOT is_deleted;

CREATE OR REPLACE FUNCTION public.fc_community_post_json(p_user_id bigint, p_post_id bigint) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT jsonb_build_object(
        'id', p.id, 'kind', p.kind, 'audience', p.audience, 'body', p.body, 'photos', to_jsonb(p.photos),
        'author', public.fc_community_person_json(p.author_id),
        'praised', public.fc_community_person_json(p.praised_user_id),
        'mentions', public.fc_community_mentions_json(p.id, NULL),
        'reactions', (SELECT jsonb_build_object('CLAP', count(*) FILTER (WHERE r.reaction = 'CLAP'),
                                                'LOVE', count(*) FILTER (WHERE r.reaction = 'LOVE'),
                                                'IDEA', count(*) FILTER (WHERE r.reaction = 'IDEA'))
                        FROM public.community_reactions r WHERE r.post_id = p.id),
        'my_reaction', (SELECT r.reaction FROM public.community_reactions r WHERE r.post_id = p.id AND r.user_id = p_user_id),
        'comments_count', (SELECT count(*) FROM public.community_comments c
                            WHERE c.post_id = p.id AND NOT c.is_deleted AND public.fc_community_can_view_comment(p_user_id, c.id)),
        'is_pinned', p.is_pinned, 'created_at', p.created_at, 'edited_at', p.edited_at,
        'can_edit', p.author_id = p_user_id,
        'can_delete', p.author_id = p_user_id OR public.fc_community_can_moderate(p_user_id, p.company_id),
        -- Publicação para todos: só o super (empresa nula não casa com a de ninguém).
        'can_pin', public.fc_community_can_moderate(p_user_id, CASE WHEN p.audience <> 'ALL' THEN p.company_id END),
        'unit_img_file_path', un.img_file_path, 'unit_img_file_name', un.img_file_name)
      FROM public.community_posts p
      -- Só quando o texto abre com a unidade: sem ela (cliente não autorizado), a foto também não sai.
      LEFT JOIN LATERAL (
          SELECT u.img_file_path, u.img_file_name
            FROM public.marketing_posts m
            JOIN public.orders_visits_assets a ON a.id = m.ova_id
            JOIN public.units u ON u.id = a.before_unit_id
           WHERE m.channel = 'community' AND m.published_url = '/community/post/' || p.id AND NOT m.is_deleted
             AND p.body LIKE 'Unidade: %'
           ORDER BY m.id DESC LIMIT 1) un ON true
     WHERE p.id = p_post_id;
$$;

COMMIT;
