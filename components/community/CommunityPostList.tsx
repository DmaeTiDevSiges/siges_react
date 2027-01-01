import React from 'react';
import type { useCommunityFeed } from '../../hooks/useCommunityFeed';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { Skeleton } from '../ui/Skeleton';
import { CommunityPostCard } from './CommunityPostCard';

interface CommunityPostListProps {
    feed: ReturnType<typeof useCommunityFeed>;
    onOpenPost(id: string): void;
    onOpenProfile(userId: string): void;
}

/** Publicações do feed ou de uma pessoa, com carregamento, erro, vazio e "Ver mais". */
export const CommunityPostList: React.FC<CommunityPostListProps> = ({ feed, onOpenPost, onOpenProfile }) => {
    const { pinned, posts, isLoading, isLoadingMore, error, hasMore, loadMore, refresh } = feed;
    const list = [...pinned, ...posts];

    return (
        <>
            {isLoading && <Skeleton count={3} height={180} variant="rectangular" />}
            {error && !list.length && <EmptyState icon="cloud_off" message={error.message} action={{ label: 'Tentar de novo', onClick: refresh }} />}
            {!isLoading && !error && !list.length && <EmptyState icon="forum" message="Nenhuma publicação ainda" />}

            {list.map(post => <CommunityPostCard key={post.id} post={post} onOpenPost={onOpenPost} onOpenProfile={onOpenProfile} />)}

            {error && list.length > 0 && <p role="alert" className="text-center text-label text-danger-strong">{error.message}</p>}
            {hasMore && <Button variant="secondary" loading={isLoadingMore} onClick={loadMore}>Ver mais publicações</Button>}
        </>
    );
};
