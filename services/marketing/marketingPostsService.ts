import { supabase } from '../core/supabase';
import { isOnline } from '../offline/offlineConfig';
import type { MarketingChannel, MarketingChecks } from '../../utils/marketingRules';

export interface MarketingPost {
    id: string;
    /** Relatório do ativo (orders_visits_assets) que deu origem ao post. */
    ovaId: string;
    channel: MarketingChannel;
    status: 'draft' | 'published';
    body: string;
    result: string;
    duration: string;
    beforePhotoUrl: string | null;
    afterPhotoUrl: string | null;
    allowClientName: boolean;
    checks: MarketingChecks;
    publishedUrl: string | null;
    publishedAt: string | null;
    createdAt: string;
}

export type MarketingPostInput = Pick<MarketingPost,
    'ovaId' | 'channel' | 'body' | 'result' | 'duration' | 'beforePhotoUrl' | 'afterPhotoUrl' | 'allowClientName' | 'checks'>;

const TABLE = 'marketing_posts';
const COLUMNS = 'id, ova_id, channel, status, body, result, duration, before_photo_url, after_photo_url, allow_client_name, '
    + 'client_authorized, team_authorized, ppe_ok, photos_safe, published_url, published_at, created_at';

const fromRow = (row: any): MarketingPost => ({
    id: String(row.id),
    ovaId: String(row.ova_id),
    channel: row.channel,
    status: row.status,
    body: row.body,
    result: row.result,
    duration: row.duration,
    beforePhotoUrl: row.before_photo_url,
    afterPhotoUrl: row.after_photo_url,
    allowClientName: row.allow_client_name,
    checks: {
        clientAuthorized: row.client_authorized,
        teamAuthorized: row.team_authorized,
        ppeOk: row.ppe_ok,
        photosSafe: row.photos_safe,
    },
    publishedUrl: row.published_url,
    publishedAt: row.published_at,
    createdAt: row.created_at,
});

const toRow = (input: MarketingPostInput) => ({
    ova_id: Number(input.ovaId),
    channel: input.channel,
    body: input.body,
    result: input.result,
    duration: input.duration,
    before_photo_url: input.beforePhotoUrl,
    after_photo_url: input.afterPhotoUrl,
    allow_client_name: input.allowClientName,
    client_authorized: input.checks.clientAuthorized,
    team_authorized: input.checks.teamAuthorized,
    ppe_ok: input.checks.ppeOk,
    photos_safe: input.checks.photosSafe,
});

/** Post na Comunidade: o link é o caminho dentro do app. */
export const COMMUNITY_POST_PATH = /^\/community\/post\/(\d+)$/;

const requireOnline = () => {
    if (!isOnline()) throw new Error('Sem conexão. Conecte-se à internet para salvar a divulgação.');
};

/** Outra aba ou aparelho mudou o rascunho: a gravação não encontra mais a linha. */
const GONE = 'Este rascunho já foi publicado ou excluído. Atualize a tela Divulgações.';

/** Posts de divulgação. Exige a permissão marketing_posts; cada um vê os da própria empresa (RLS da migration 20261309). */
export const marketingPostsService = {
    /** Com `ovaId`, só as daquele relatório de ativo. */
    async getMarketingPosts(ovaId?: string): Promise<MarketingPost[]> {
        const query = supabase.from(TABLE).select(COLUMNS).eq('is_deleted', false);
        const { data, error } = await (ovaId ? query.eq('ova_id', Number(ovaId)) : query).order('created_at', { ascending: false });
        if (error) throw new Error(error.message);
        return (data ?? []).map(fromRow);
    },

    async saveMarketingPost(input: MarketingPostInput, id?: string): Promise<MarketingPost> {
        requireOnline();
        const query = id
            ? supabase.from(TABLE).update(toRow(input)).eq('id', Number(id)).eq('status', 'draft').eq('is_deleted', false)
            : supabase.from(TABLE).insert(toRow(input));
        const { data, error } = await query.select(COLUMNS).maybeSingle();
        if (error) throw new Error(error.message);
        if (!data) throw new Error(GONE);
        return fromRow(data);
    },

    /** O banco recusa se faltar alguma conferência. */
    async publishMarketingPost(id: string, url: string): Promise<void> {
        const link = url.trim();
        if (!/^https:\/\/\S+$/.test(link) && !COMMUNITY_POST_PATH.test(link)) throw new Error('Informe o link do post, começando com https://');
        requireOnline();
        const { data, error } = await supabase.from(TABLE).update({ status: 'published', published_url: link })
            .eq('id', Number(id)).eq('status', 'draft').eq('is_deleted', false).select('id').maybeSingle();
        if (error) throw new Error(error.message);
        if (!data) throw new Error(GONE);
    },

    async deleteMarketingPost(id: string): Promise<void> {
        requireOnline();
        const { error } = await supabase.from(TABLE).update({ is_deleted: true }).eq('id', Number(id)).select('id').single();
        if (error) throw new Error(error.message);
    },
};
