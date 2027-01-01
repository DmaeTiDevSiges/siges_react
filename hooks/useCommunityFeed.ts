import { useInfiniteQuery } from '@tanstack/react-query';
import { dataService } from '../services/dataService';
import type { CommunityPost, CommunityScope } from '../types/community';

/** Tamanho da página em fn_community_feed: página cheia = pode haver mais. */
const PAGE_SIZE = 20;

/** Publicações do feed ou, com `authorId`, as de uma pessoa. Busca de novo ao voltar para o app. */
export const useCommunityFeed = ({ scope, authorId }: { scope: CommunityScope; authorId?: string }) => {
    const query = useInfiniteQuery({
        queryKey: ['community', 'feed', scope, authorId],
        queryFn: ({ pageParam }) => dataService.getCommunityFeed({ scope, authorId, beforeId: pageParam }),
        initialPageParam: undefined as string | undefined,
        getNextPageParam: last => (last.posts.length === PAGE_SIZE ? last.posts[PAGE_SIZE - 1].id : undefined),
        refetchOnWindowFocus: true,
    });
    const pages = query.data?.pages ?? [];

    return {
        pinned: pages[0]?.pinned ?? [] as CommunityPost[],
        posts: pages.flatMap(page => page.posts),
        isLoading: query.isLoading,
        isRefreshing: query.isFetching,
        error: query.error,
        hasMore: query.hasNextPage,
        loadMore: () => { void query.fetchNextPage(); },
        refresh: () => { void query.refetch(); },
    };
};
