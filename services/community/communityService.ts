import { supabase } from '../core/supabase';
import { getPublicImageUrl } from '../media/imageUtils';
import { isOnline } from '../offline/offlineConfig';
import type { ContentReportReason } from '../moderation/contentReportService';
import type {
    CommunityAudience, CommunityComment, CommunityGroup, CommunityMention, CommunityPerson, CommunityPost, CommunityPostInput,
    CommunityProfile, CommunityReaction, CommunityScope, CommunityTeammate,
} from '../../types/community';

/** Toda leitura e gravação passa por estas funções do banco (migration 20261308), que conferem quem pode ver. */
const call = async (fn: string, args: Record<string, unknown> = {}): Promise<any> => {
    if (!isOnline()) throw new Error('Sem conexão. Conecte-se à internet para usar a Comunidade.');
    const { data, error } = await supabase.rpc(fn, args);
    if (error) throw new Error(error.message);
    return data;
};

const toPerson = (row: any): CommunityPerson => ({
    id: String(row.id),
    name: row.name,
    avatarUrl: row.img_file_path && row.img_file_name && row.img_file_name !== 'noImageUser.png'
        ? getPublicImageUrl(row.img_file_path, row.img_file_name, { width: 96, height: 96, resize: 'cover' }) || null
        : null,
    jobName: row.job_name ?? null,
    teamName: row.team_name ?? null,
    companyName: row.company_name ?? null,
});

const toTeammate = (row: any): CommunityTeammate => ({ ...toPerson(row), alwaysSees: row.always_sees === true });

const toMentions = (rows: any[]): CommunityMention[] => (rows ?? []).map(m => ({ id: String(m.id), name: m.name }));

const toPost = (row: any): CommunityPost => ({
    id: String(row.id),
    kind: row.kind,
    audience: row.audience,
    body: row.body,
    photos: row.photos ?? [],
    author: toPerson(row.author),
    praised: row.praised ? toPerson(row.praised) : null,
    mentions: toMentions(row.mentions),
    reactions: row.reactions,
    myReaction: row.my_reaction,
    commentsCount: row.comments_count,
    isPinned: row.is_pinned,
    createdAt: row.created_at,
    editedAt: row.edited_at,
    canEdit: row.can_edit,
    canDelete: row.can_delete,
    canPin: row.can_pin,
    unitPhotoUrl: row.unit_img_file_path && row.unit_img_file_name
        ? getPublicImageUrl(row.unit_img_file_path, row.unit_img_file_name, { width: 96, height: 96, resize: 'cover' }) || null
        : null,
});

const toComment = (row: any): CommunityComment => ({
    id: String(row.id),
    postId: String(row.post_id),
    body: row.body,
    photos: row.photos ?? [],
    author: toPerson(row.author),
    mentions: toMentions(row.mentions),
    createdAt: row.created_at,
    editedAt: row.edited_at,
    canEdit: row.can_edit,
    canDelete: row.can_delete,
});

const toId = (id?: string | null): number | null => (id ? Number(id) : null);

export const communityService = {
    /** Páginas de 20. `beforeId` = último id recebido; as fixadas só vêm na primeira página. */
    async getCommunityFeed(p: { scope: CommunityScope; authorId?: string; beforeId?: string }): Promise<{ pinned: CommunityPost[]; posts: CommunityPost[] }> {
        const data = await call('fn_community_feed', { p_scope: p.scope, p_author_id: toId(p.authorId), p_before_id: toId(p.beforeId) });
        return { pinned: (data?.pinned ?? []).map(toPost), posts: (data?.posts ?? []).map(toPost) };
    },

    /** null = removida ou sem acesso. */
    async getCommunityPost(id: string): Promise<CommunityPost | null> {
        const data = await call('fn_community_post_get', { p_post_id: Number(id) });
        return data ? toPost(data) : null;
    },

    async createCommunityPost(input: CommunityPostInput): Promise<string> {
        return String(await call('fn_community_post_create', {
            p_client_uuid: input.clientUuid,
            p_kind: input.kind,
            p_audience: input.audience,
            p_body: input.body.trim(),
            p_photos: input.photos,
            p_praised_user_id: toId(input.praisedUserId),
            p_mention_ids: input.mentionIds.map(Number),
            ...(input.hiddenUserIds?.length ? { p_hidden_user_ids: input.hiddenUserIds.map(Number) } : {}),
            ...(input.visibleUserIds?.length ? { p_visible_user_ids: input.visibleUserIds.map(Number) } : {}),
        }));
    },

    async updateCommunityPost(id: string, body: string, mentionIds: string[]): Promise<void> {
        await call('fn_community_post_update', { p_post_id: Number(id), p_body: body.trim(), p_mention_ids: mentionIds.map(Number) });
    },

    async deleteCommunityPost(id: string): Promise<void> {
        await call('fn_community_post_delete', { p_post_id: Number(id) });
    },

    async pinCommunityPost(id: string, pinned: boolean): Promise<void> {
        await call('fn_community_post_pin', { p_post_id: Number(id), p_pinned: pinned });
    },

    /** null tira a reação. */
    async reactToCommunityPost(id: string, reaction: CommunityReaction | null): Promise<void> {
        await call('fn_community_react', { p_post_id: Number(id), p_reaction: reaction });
    },

    async getCommunityComments(postId: string): Promise<CommunityComment[]> {
        return ((await call('fn_community_comments', { p_post_id: Number(postId) })) ?? []).map(toComment);
    },

    /** Sem `id`, comentário novo. Editar não troca as fotos. */
    async saveCommunityComment(p: { id?: string; postId: string; body: string; mentionIds: string[]; photos?: string[] }): Promise<string> {
        return String(await call('fn_community_comment_save', {
            p_comment_id: toId(p.id), p_post_id: Number(p.postId), p_body: p.body.trim(), p_mention_ids: p.mentionIds.map(Number),
            ...(p.photos?.length ? { p_photos: p.photos } : {}), // só com foto: comentar funciona antes da migration 20261317
        }));
    },

    async deleteCommunityComment(id: string): Promise<void> {
        await call('fn_community_comment_delete', { p_comment_id: Number(id) });
    },

    /** Até 8 pessoas que podem ver a publicação (ou que a veriam, com o público escolhido). */
    async searchCommunityPeople(query: string, target: { audience: CommunityAudience; visibleUserIds?: string[] } | { postId: string }): Promise<CommunityPerson[]> {
        const data = await call('fn_community_people', {
            p_query: query,
            p_audience: 'audience' in target ? target.audience : null,
            p_post_id: 'postId' in target ? Number(target.postId) : null,
            ...('audience' in target && target.visibleUserIds ? { p_visible_user_ids: target.visibleUserIds.map(Number) } : {}),
        });
        return (data ?? []).map(toPerson);
    },

    /** Minha equipe: quem tem acesso à Comunidade, menos eu e os bloqueios. */
    async getCommunityTeam(): Promise<CommunityTeammate[]> {
        return ((await call('fn_community_team')) ?? []).map(toTeammate);
    },

    /** Meus grupos, com quem ainda tem acesso à Comunidade e sem bloqueio comigo. */
    async getCommunityGroups(): Promise<CommunityGroup[]> {
        return ((await call('fn_community_groups')) ?? []).map((row: any) => ({ id: String(row.id), name: row.name, people: row.people.map(toTeammate) }));
    },

    /** Sem `id`, grupo novo. A lista substitui a anterior; as publicações já feitas não mudam. */
    async saveCommunityGroup(p: { id?: string; name: string; userIds: string[] }): Promise<string> {
        return String(await call('fn_community_group_save', { p_group_id: toId(p.id), p_name: p.name.trim(), p_user_ids: p.userIds.map(Number) }));
    },

    async deleteCommunityGroup(id: string): Promise<void> {
        await call('fn_community_group_delete', { p_group_id: Number(id) });
    },

    /** null = sem acesso ou bloqueio entre as duas pessoas. */
    async getCommunityProfile(userId: string): Promise<CommunityProfile | null> {
        const data = await call('fn_community_profile', { p_user_id: Number(userId) });
        return data ? { person: toPerson(data.person), badges: data.badges ?? [] } : null;
    },

    /** true = registrada; false = a pessoa já tinha denunciado. */
    async reportCommunityContent(p: {
        target: { postId: string } | { commentId: string } | { userId: string };
        reason: ContentReportReason;
        comments?: string;
    }): Promise<boolean> {
        return (await call('fn_community_report', {
            p_post_id: 'postId' in p.target ? Number(p.target.postId) : null,
            p_comment_id: 'commentId' in p.target ? Number(p.target.commentId) : null,
            p_user_id: 'userId' in p.target ? Number(p.target.userId) : null,
            p_reason: p.reason,
            p_comments: p.comments?.trim() || null,
        })) === true;
    },

    async setCommunityBlock(userId: string, blocked: boolean): Promise<void> {
        await call('fn_community_block', { p_user_id: Number(userId), p_blocked: blocked });
    },

    async getCommunityBlocked(): Promise<CommunityPerson[]> {
        return ((await call('fn_community_blocked')) ?? []).map(toPerson);
    },

    async getCommunityRulesAccepted(): Promise<boolean> {
        return (await call('fn_community_rules_status')) === true;
    },

    async acceptCommunityRules(): Promise<void> {
        await call('fn_community_rules_accept');
    },
};
