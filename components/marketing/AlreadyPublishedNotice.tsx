import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { usePermissions } from '../../contexts/PermissionsContext';
import { dataService } from '../../services/dataService';
import { COMMUNITY_POST_PATH } from '../../services/marketing/marketingPostsService';
import { formatDateInBrazil } from '../../utils/formatters';
import { MARKETING_CHANNEL_LABEL } from '../../utils/marketingRules';
import { Button } from '../ui/Button';

interface Props {
    /** Relatório do ativo (orders_visits_assets). */
    ovaId: string;
    onOpenCommunityPost?: (id: string) => void;
}

/** Avisa que o serviço já foi divulgado, com atalho para cada post. Só para quem pode divulgar. */
export const AlreadyPublishedNotice: React.FC<Props> = ({ ovaId, onOpenCommunityPost }) => {
    const { canView } = usePermissions();
    const { data } = useQuery({ queryKey: ['marketing-posts', 'ova', ovaId], queryFn: () => dataService.getMarketingPosts(ovaId) });
    const posts = (data ?? []).filter(post => post.status === 'published');
    if (!posts.length) return null;

    return (
        <section className="rounded-2xl bg-brand-soft p-4">
            <p className="flex items-center gap-2 text-label font-semibold text-fg">
                <span className="material-symbols-outlined text-[20px] text-brand" aria-hidden="true">campaign</span>
                <span>{posts.length === 1 ? 'Já divulgado' : `Já divulgado ${posts.length} vezes`}</span>
            </p>
            <ul>
                {posts.map(post => {
                    const communityId = COMMUNITY_POST_PATH.exec(post.publishedUrl ?? '')?.[1];
                    return (
                        <li key={post.id} className="flex min-h-9 flex-wrap items-center justify-between gap-2">
                            <span className="text-label text-fg-muted">{MARKETING_CHANNEL_LABEL[post.channel]} · {formatDateInBrazil(post.publishedAt ?? post.createdAt, 'date')}</span>
                            {communityId && onOpenCommunityPost && canView('community') && (
                                <Button size="sm" variant="ghost" onClick={() => onOpenCommunityPost(communityId)}>Ver post</Button>
                            )}
                            {!communityId && post.publishedUrl && (
                                <a href={post.publishedUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center px-2 text-label text-brand">Ver post</a>
                            )}
                        </li>
                    );
                })}
            </ul>
        </section>
    );
};
