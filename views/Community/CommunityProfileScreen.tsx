import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BlockPersonModal } from '../../components/community/BlockPersonModal';
import { CommunityPostList } from '../../components/community/CommunityPostList';
import { getPersonDetails } from '../../components/community/PeopleSuggestions';
import { ReportContentButton } from '../../components/moderation/ReportContentButton';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Skeleton } from '../../components/ui/Skeleton';
import { UserAvatar } from '../../components/ui/UserAvatar';
import { useCommunityFeed } from '../../hooks/useCommunityFeed';
import { dataService } from '../../services/dataService';
import type { CommunityPerson, CommunityProfile } from '../../types/community';

/** Mesmos ícones das conquistas no Perfil e no ranking. */
const BADGE_ICONS: Record<string, string> = {
    PERFECT_MONTH: 'emoji_events',
    TOP_1: 'workspace_premium',
    TOP_3: 'military_tech',
    STREAK_3: 'local_fire_department',
    IMPROVEMENT: 'trending_up',
};
const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

interface CommunityProfileScreenProps {
    userId: string;
    currentUserId: string;
    onOpenPost(id: string): void;
    onOpenProfile(userId: string): void;
    onOpenFeed(): void;
}

/** Perfil de uma pessoa na Comunidade, com as publicações que quem olha pode ver. */
export const CommunityProfileScreen: React.FC<CommunityProfileScreenProps> = ({ userId, currentUserId, onOpenPost, onOpenProfile, onOpenFeed }) => {
    const { data: profile, isLoading, error, refetch } = useQuery({
        queryKey: ['community', 'profile', userId],
        queryFn: () => dataService.getCommunityProfile(userId),
    });

    return (
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4">
            {isLoading && <Skeleton count={2} height={180} variant="rectangular" />}
            {error && !profile && <EmptyState icon="cloud_off" message={error.message} action={{ label: 'Tentar de novo', onClick: () => void refetch() }} />}
            {profile === null && !error && (
                <EmptyState icon="person_off" message="Perfil não disponível" action={{ label: 'Ir para a Comunidade', onClick: onOpenFeed }} />
            )}
            {profile && (
                <>
                    <ProfileCard profile={profile} isOwn={userId === String(currentUserId)} onBlocked={onOpenFeed} />
                    <ProfilePosts userId={userId} onOpenPost={onOpenPost} onOpenProfile={onOpenProfile} />
                </>
            )}
        </div>
    );
};

const ProfileCard: React.FC<{ profile: CommunityProfile; isOwn: boolean; onBlocked(): void }> = ({ profile: { person, badges }, isOwn, onBlocked }) => (
    <Card>
        <div className="flex items-center gap-4">
            <UserAvatar src={person.avatarUrl ?? undefined} name={person.name} size="lg" visitOpen={false} />
            <div className="min-w-0">
                <h2 className="text-title text-fg">{person.name}</h2>
                <p className="text-label text-fg-muted">{getPersonDetails(person)}</p>
            </div>
        </div>
        {badges.length > 0 && (
            <section aria-label="Conquistas" className="mt-4 flex flex-col gap-2">
                <h3 className="text-label font-semibold text-fg">Conquistas</h3>
                <ul className="flex flex-wrap gap-2">
                    {badges.map(badge => (
                        <li key={`${badge.code}-${badge.year}-${badge.month}`} className="flex items-center gap-2 rounded-card bg-surface-2 px-3 py-2">
                            <span className="material-symbols-outlined text-[20px] text-brand" aria-hidden="true">{BADGE_ICONS[badge.code] ?? 'star'}</span>
                            <span>
                                <span className="block text-label text-fg">{badge.name}</span>
                                <span className="block text-caption text-fg-muted">{`${MONTHS[badge.month - 1]} ${badge.year}`}</span>
                            </span>
                        </li>
                    ))}
                </ul>
            </section>
        )}
        {!isOwn && <ProfileModeration person={person} onBlocked={onBlocked} />}
    </Card>
);

const ProfileModeration: React.FC<{ person: CommunityPerson; onBlocked(): void }> = ({ person, onBlocked }) => {
    const [isBlockOpen, setIsBlockOpen] = useState(false);
    return (
        <div className="mt-4 flex items-center justify-between gap-2">
            <ReportContentButton
                subject={`perfil de ${person.name}`}
                onReport={(reason, comments) => dataService.reportCommunityContent({ target: { userId: person.id }, reason, comments })}
            />
            <Button variant="secondary" size="sm" className="h-11" aria-label={`Bloquear ${person.name}`} onClick={() => setIsBlockOpen(true)}>Bloquear</Button>
            <BlockPersonModal person={person} isOpen={isBlockOpen} onClose={() => setIsBlockOpen(false)} onBlocked={onBlocked} />
        </div>
    );
};

/** Só monta (e só busca) depois que o perfil abre. */
const ProfilePosts: React.FC<Pick<CommunityProfileScreenProps, 'userId' | 'onOpenPost' | 'onOpenProfile'>> = ({ userId, onOpenPost, onOpenProfile }) => (
    <CommunityPostList feed={useCommunityFeed({ scope: 'all', authorId: userId })} onOpenPost={onOpenPost} onOpenProfile={onOpenProfile} />
);
