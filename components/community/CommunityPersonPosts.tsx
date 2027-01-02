import React from 'react';
import { useCommunityFeed } from '../../hooks/useCommunityFeed';
import { CommunityPostList } from './CommunityPostList';

interface CommunityPersonPostsProps {
    userId: string;
    onOpenPost(id: string): void;
    onOpenProfile(userId: string): void;
}

/** Postagens de uma pessoa na Comunidade. Só busca quando monta. */
export const CommunityPersonPosts: React.FC<CommunityPersonPostsProps> = ({ userId, onOpenPost, onOpenProfile }) => (
    <CommunityPostList feed={useCommunityFeed({ scope: 'all', authorId: userId })} onOpenPost={onOpenPost} onOpenProfile={onOpenProfile} />
);
