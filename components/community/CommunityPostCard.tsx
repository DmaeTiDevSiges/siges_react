import React, { useCallback, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useCommunityReaction } from '../../hooks/useCommunityReaction';
import { useCommunityRules } from '../../hooks/useCommunityRules';
import { dataService } from '../../services/dataService';
import type { CommunityAudience, CommunityPost, CommunityReaction } from '../../types/community';
import { formatRelativeTime, parseBrazilDate } from '../../utils/formatters';
import { MAX_POST_LENGTH } from '../../utils/communityRules';
import { ReportContentButton } from '../moderation/ReportContentButton';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ConfirmDeleteModal } from '../ui/ConfirmDeleteModal';
import { IconButton } from '../ui/IconButton';
import { Modal } from '../ui/Modal';
import { PhotoViewer } from '../ui/PhotoViewer';
import { UserAvatar } from '../ui/UserAvatar';
import { BlockPersonModal } from './BlockPersonModal';
import { CommunityText } from './CommunityText';
import { CommunityTextForm } from './CommunityTextForm';
import { getPersonDetails } from './PeopleSuggestions';
import { PrivatePhoto } from './PrivatePhoto';

const REACTIONS: { id: CommunityReaction; label: string; icon: string }[] = [
    { id: 'CLAP', label: 'Aplaudir', icon: 'celebration' },
    { id: 'LOVE', label: 'Amei', icon: 'favorite' },
    { id: 'IDEA', label: 'Boa ideia', icon: 'lightbulb' },
];

const AUDIENCES: Record<CommunityAudience, { label: string; icon: string }> = {
    ALL: { label: 'Todos', icon: 'public' },
    COMPANY: { label: 'Empresa', icon: 'apartment' },
    TEAM: { label: 'Equipe', icon: 'groups' },
    GROUP: { label: 'Grupo', icon: 'group' },
};

const FOCUS = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40';

interface CommunityPostCardProps {
    post: CommunityPost;
    onOpenPost(id: string): void;
    onOpenProfile(userId: string): void;
    /** A tela da publicação aberta sai dela depois de excluir ou de bloquear quem publicou. */
    onRemoved?(): void;
}

export const CommunityPostCard: React.FC<CommunityPostCardProps> = ({ post, onOpenPost, onOpenProfile, onRemoved }) => {
    const client = useQueryClient();
    const reaction = useCommunityReaction(post.id);
    const rules = useCommunityRules();
    const [openWindow, setOpenWindow] = useState<'menu' | 'edit' | 'delete' | 'block' | null>(null);
    const [isSaving, setIsSaving] = useState(false);
    const [photoUrls, setPhotoUrls] = useState<Record<string, string | null>>({});
    const [openPhoto, setOpenPhoto] = useState<string | null>(null);

    const handleUrlChange = useCallback((path: string, url: string | null) => setPhotoUrls(urls => ({ ...urls, [path]: url })), []);
    const refresh = () => { void client.invalidateQueries({ queryKey: ['community'] }); };
    const close = () => setOpenWindow(null);

    const run = async (action: () => Promise<void>, success: string, onSuccess?: () => void) => {
        setIsSaving(true);
        try {
            await action();
            toast.success(success);
            close();
            refresh();
            onSuccess?.();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Não foi possível concluir. Tente de novo.');
        } finally {
            setIsSaving(false);
        }
    };

    const readyPhotos = post.photos.filter(path => photoUrls[path]);
    const audience = AUDIENCES[post.audience];

    return (
        <Card>
            <article aria-label={`Publicação de ${post.author.name}`} className="flex flex-col gap-3">
                {post.isPinned && (
                    <p className="flex items-center gap-1 text-caption font-semibold text-fg-muted">
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">keep</span>
                        <span>Fixada</span>
                    </p>
                )}

                <header className="flex items-start gap-3">
                    <button
                        type="button"
                        aria-label={`Ver perfil de ${post.author.name}`}
                        onClick={() => onOpenProfile(post.author.id)}
                        className={`flex min-w-0 flex-1 items-center gap-3 rounded-card text-left ${FOCUS}`}
                    >
                        <UserAvatar src={post.author.avatarUrl ?? undefined} name={post.author.name} size="sm" visitOpen={false} />
                        <span className="min-w-0">
                            <span className="block truncate text-body font-semibold text-fg">{post.author.name}</span>
                            <span className="block truncate text-caption text-fg-muted">{getPersonDetails(post.author)}</span>
                            <span className="flex items-center gap-1 text-caption text-fg-muted">
                                {formatRelativeTime(parseBrazilDate(post.createdAt))}
                                {post.editedAt && ' · editada'}
                                {' · '}
                                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">{audience.icon}</span>
                                {audience.label}
                            </span>
                        </span>
                    </button>
                    <IconButton icon="more_vert" ariaLabel={`Mais opções da publicação de ${post.author.name}`} onClick={() => setOpenWindow('menu')} />
                </header>

                {post.praised && (
                    <p className="flex items-center gap-2 rounded-card bg-brand-soft px-3 py-2 text-label text-fg">
                        <span className="material-symbols-outlined text-[20px] text-brand" aria-hidden="true">workspace_premium</span>
                        <span>
                            {post.author.name} elogiou{' '}
                            <button type="button" onClick={() => onOpenProfile(post.praised!.id)} className={`rounded font-semibold text-brand ${FOCUS}`}>
                                {post.praised.name}
                            </button>
                        </span>
                    </p>
                )}

                {post.body && <CommunityText body={post.body} mentions={post.mentions} onOpenProfile={onOpenProfile} />}

                {post.photos.length > 0 && (
                    <div className={`grid gap-2 ${post.photos.length > 1 ? 'grid-cols-2' : ''}`}>
                        {post.photos.map((path, index) => (
                            <PrivatePhoto
                                key={path}
                                path={path}
                                alt={`Foto ${index + 1} de ${post.author.name}`}
                                openLabel={`Ampliar foto ${index + 1} de ${post.author.name}`}
                                onOpen={() => setOpenPhoto(path)}
                                onUrlChange={handleUrlChange}
                                className={post.photos.length > 1 ? 'aspect-square' : 'aspect-[4/3]'}
                            />
                        ))}
                    </div>
                )}

                <footer className="flex flex-wrap items-center gap-2">
                    {REACTIONS.map(({ id, label, icon }) => {
                        const isMine = post.myReaction === id;
                        return (
                            <button
                                key={id}
                                type="button"
                                title={label}
                                aria-label={`${label}, ${post.reactions[id]}`}
                                aria-pressed={isMine}
                                onClick={() => rules.requireAcceptance(() => reaction.mutate({ previous: post.myReaction, next: isMine ? null : id }))}
                                className={`flex h-11 min-w-11 items-center justify-center gap-1 rounded-full px-3 text-label tabular-nums transition-colors active:scale-[0.98] ${FOCUS} ${isMine ? 'bg-brand-soft font-semibold text-brand' : 'bg-surface-2 text-fg-muted'}`}
                            >
                                <span className="material-symbols-outlined text-[20px]" aria-hidden="true" style={{ fontVariationSettings: `'FILL' ${isMine ? 1 : 0}` }}>{icon}</span>
                                {post.reactions[id] > 0 && post.reactions[id]}
                            </button>
                        );
                    })}
                    <button
                        type="button"
                        aria-label={post.commentsCount === 1 ? '1 comentário' : `${post.commentsCount} comentários`}
                        onClick={() => onOpenPost(post.id)}
                        className={`flex h-11 min-w-11 items-center justify-center gap-1 rounded-full bg-surface-2 px-3 text-label tabular-nums text-fg-muted active:scale-[0.98] ${FOCUS}`}
                    >
                        <span className="material-symbols-outlined text-[20px]" aria-hidden="true">comment</span>
                        {post.commentsCount > 0 && post.commentsCount}
                    </button>
                    {!post.canEdit && ( // só o autor edita
                        <span className="ml-auto">
                            <ReportContentButton
                                subject={`publicação de ${post.author.name}`}
                                onReport={(reason, comments) => dataService.reportCommunityContent({ target: { postId: post.id }, reason, comments })}
                            />
                        </span>
                    )}
                </footer>
            </article>

            <Modal isOpen={openWindow === 'menu'} onClose={close} title="Opções da publicação" compact>
                <div className="flex flex-col gap-2">
                    {post.canPin && (
                        <Button
                            variant="secondary"
                            fullWidth
                            loading={isSaving}
                            onClick={() => run(() => dataService.pinCommunityPost(post.id, !post.isPinned), post.isPinned ? 'Publicação desafixada.' : 'Publicação fixada.')}
                        >
                            {post.isPinned ? 'Desafixar' : 'Fixar no topo'}
                        </Button>
                    )}
                    {post.canEdit && <Button variant="secondary" fullWidth disabled={isSaving} onClick={() => setOpenWindow('edit')}>Editar</Button>}
                    {post.canDelete && <Button variant="danger" fullWidth disabled={isSaving} onClick={() => setOpenWindow('delete')}>Excluir</Button>}
                    {!post.canEdit && ( // só o autor edita
                        <Button variant="secondary" fullWidth disabled={isSaving} onClick={() => setOpenWindow('block')}>{`Bloquear ${post.author.name}`}</Button>
                    )}
                </div>
            </Modal>

            <Modal isOpen={openWindow === 'edit'} onClose={close} title="Editar publicação" maxWidth="lg" compact closeOnBackdrop={false}>
                <CommunityTextForm
                    label="Texto da publicação"
                    submitLabel="Salvar"
                    postId={post.id}
                    rows={5}
                    initialBody={post.body}
                    initialMentions={post.mentions}
                    validate={length => {
                        if (length > MAX_POST_LENGTH) return 'O texto pode ter até 3.000 caracteres.';
                        return length || post.photos.length ? null : 'Escreva algo.';
                    }}
                    onCancel={close}
                    onSubmit={async (body, mentionIds) => {
                        await dataService.updateCommunityPost(post.id, body, mentionIds);
                        close();
                        refresh();
                    }}
                />
            </Modal>

            <ConfirmDeleteModal
                isOpen={openWindow === 'delete'}
                onClose={close}
                onConfirm={() => run(() => dataService.deleteCommunityPost(post.id), 'Publicação excluída.', onRemoved)}
                title="Excluir publicação?"
                description="As fotos e os comentários deixam de aparecer para todos. Não dá para desfazer."
                confirmText="Excluir publicação"
                cancelText="Cancelar"
                isLoading={isSaving}
            />

            <BlockPersonModal person={post.author} isOpen={openWindow === 'block'} onClose={close} onBlocked={onRemoved} />
            {rules.modal}

            {openPhoto && photoUrls[openPhoto] && (
                <PhotoViewer
                    images={readyPhotos.map(path => photoUrls[path]!)}
                    initialIndex={readyPhotos.indexOf(openPhoto)}
                    alt={`Foto de ${post.author.name}`}
                    onClose={() => setOpenPhoto(null)}
                />
            )}
        </Card>
    );
};
