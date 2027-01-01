import React, { useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CommunityComments } from '../../components/community/CommunityComments';
import { CommunityPostCard } from '../../components/community/CommunityPostCard';
import { EmptyState } from '../../components/ui/EmptyState';
import { Skeleton } from '../../components/ui/Skeleton';
import { dataService } from '../../services/dataService';
import { COMMUNITY_REFRESH_MS } from '../../utils/communityRules';

interface CommunityPostScreenProps {
    postId: string;
    currentUserId: string;
    onOpenProfile(userId: string): void;
    onOpenFeed(): void;
}

/** Publicação aberta, com os comentários. */
export const CommunityPostScreen: React.FC<CommunityPostScreenProps> = ({ postId, currentUserId, onOpenProfile, onOpenFeed }) => {
    const commentsRef = useRef<HTMLDivElement>(null);
    const { data: post, isLoading, error, refetch } = useQuery({
        queryKey: ['community', 'post-detail', postId],
        queryFn: () => dataService.getCommunityPost(postId),
        refetchOnWindowFocus: true,
        refetchInterval: COMMUNITY_REFRESH_MS,
    });

    return (
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4">
            {isLoading && <Skeleton count={2} height={180} variant="rectangular" />}
            {error && !post && <EmptyState icon="cloud_off" message={error.message} action={{ label: 'Tentar de novo', onClick: () => void refetch() }} />}
            {post === null && !error && (
                <EmptyState icon="forum" message="Publicação não disponível" action={{ label: 'Ir para a Comunidade', onClick: onOpenFeed }} />
            )}
            {post && (
                <>
                    <CommunityPostCard
                        post={post}
                        onOpenPost={() => commentsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                        onOpenProfile={onOpenProfile}
                        onRemoved={onOpenFeed}
                    />
                    <div ref={commentsRef}>
                        <CommunityComments postId={postId} currentUserId={currentUserId} onOpenProfile={onOpenProfile} />
                    </div>
                </>
            )}
        </div>
    );
};
