import { InfiniteData, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { dataService } from '../services/dataService';
import type { CommunityPost, CommunityReaction } from '../types/community';
import { applyReaction } from '../utils/communityRules';

type FeedPage = { pinned: CommunityPost[]; posts: CommunityPost[] };
type Change = { previous: CommunityReaction | null; next: CommunityReaction | null };

/** Reage na hora, em todas as telas abertas, e volta atrás se o banco recusar. */
export const useCommunityReaction = (postId: string) => {
    const client = useQueryClient();

    const updatePost = (change: (post: CommunityPost) => CommunityPost) => {
        const update = (post: CommunityPost) => (post.id === postId ? change(post) : post);
        client.setQueriesData<InfiniteData<FeedPage>>({ queryKey: ['community', 'feed'] }, data => data && {
            ...data, pages: data.pages.map(page => ({ pinned: page.pinned.map(update), posts: page.posts.map(update) })),
        });
        client.setQueryData<CommunityPost | null>(['community', 'post-detail', postId], post => post && update(post));
    };

    return useMutation({
        // Um envio por vez: toques seguidos chegam ao banco na ordem em que foram feitos.
        scope: { id: `community-reaction-${postId}` },
        mutationFn: ({ next }: Change) => dataService.reactToCommunityPost(postId, next),
        onMutate: async ({ next }) => {
            // Uma busca em andamento traria a contagem antiga por cima.
            await Promise.all([
                client.cancelQueries({ queryKey: ['community', 'feed'] }),
                client.cancelQueries({ queryKey: ['community', 'post-detail', postId] }),
            ]);
            updatePost(post => applyReaction(post, next));
        },
        onError: (error, { previous, next }) => {
            // Se a pessoa já trocou de novo, o próximo envio decide.
            updatePost(post => (post.myReaction === next ? applyReaction(post, previous) : post));
            toast.error(error.message);
        },
    });
};
