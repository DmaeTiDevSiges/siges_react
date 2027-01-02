import React, { useState } from 'react';
import { BlockedPeopleModal } from '../../components/community/BlockedPeopleModal';
import { CommunityComposer } from '../../components/community/CommunityComposer';
import { CommunityPills } from '../../components/community/CommunityPills';
import { CommunityPostList } from '../../components/community/CommunityPostList';
import { Button } from '../../components/ui/Button';
import { IconButton } from '../../components/ui/IconButton';
import { Modal } from '../../components/ui/Modal';
import { useCommunityFeed } from '../../hooks/useCommunityFeed';
import type { User } from '../../types';
import type { CommunityScope } from '../../types/community';

interface CommunityFeedProps {
    currentUser: User;
    onOpenPost(id: string): void;
    onOpenProfile(userId: string): void;
}

/** Feed da Comunidade, do mais novo para o mais antigo, com as fixadas no topo. */
export const CommunityFeed: React.FC<CommunityFeedProps> = ({ currentUser, onOpenPost, onOpenProfile }) => {
    const [scope, setScope] = useState<CommunityScope>('all');
    const [isComposerOpen, setIsComposerOpen] = useState(false);
    const [openWindow, setOpenWindow] = useState<'menu' | 'blocked' | null>(null);
    const closeWindow = () => setOpenWindow(null);
    const feed = useCommunityFeed({ scope });

    const scopes: { value: CommunityScope; label: string }[] = [
        { value: 'all', label: 'Todos' },
        ...(currentUser.companyId ? [{ value: 'company' as const, label: 'Minha empresa' }] : []),
        ...(currentUser.teamId ? [{ value: 'team' as const, label: 'Minha equipe' }] : []),
    ];

    return (
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4 pb-24">
            <div className="flex items-start justify-between gap-2">
                <CommunityPills label="Mostrar" options={scopes} value={scope} onChange={next => setScope(next)} />
                <div className="flex shrink-0 gap-2">
                    <IconButton icon="refresh" ariaLabel="Atualizar" disabled={feed.isRefreshing} onClick={feed.refresh} />
                    <IconButton icon="more_vert" ariaLabel="Opções da Comunidade" onClick={() => setOpenWindow('menu')} />
                </div>
            </div>

            <CommunityPostList feed={feed} onOpenPost={onOpenPost} onOpenProfile={onOpenProfile} />

            <button
                type="button"
                aria-label="Nova postagem"
                onClick={() => setIsComposerOpen(true)}
                className="fixed bottom-[calc(var(--bottom-nav-h,calc(4.5rem+env(safe-area-inset-bottom,0px)))+1rem)] md:bottom-6 right-6 z-20 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-white shadow-lg shadow-primary/30 transition-all active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            >
                <span className="material-symbols-outlined" aria-hidden="true">edit</span>
            </button>

            <CommunityComposer currentUser={currentUser} isOpen={isComposerOpen} onClose={() => setIsComposerOpen(false)} />
            <Modal isOpen={openWindow === 'menu'} onClose={closeWindow} title="Opções da Comunidade" compact>
                <Button variant="secondary" fullWidth onClick={() => setOpenWindow('blocked')}>Pessoas bloqueadas</Button>
            </Modal>
            <BlockedPeopleModal isOpen={openWindow === 'blocked'} onClose={closeWindow} />
        </div>
    );
};
