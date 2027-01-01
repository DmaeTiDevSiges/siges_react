import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { dataService } from '../../services/dataService';
import type { CommunityComment } from '../../types/community';
import { formatRelativeTime, parseBrazilDate } from '../../utils/formatters';
import { COMMUNITY_REFRESH_MS, getCommentError } from '../../utils/communityRules';
import { ReportContentButton } from '../moderation/ReportContentButton';
import { ConfirmDeleteModal } from '../ui/ConfirmDeleteModal';
import { EmptyState } from '../ui/EmptyState';
import { IconButton } from '../ui/IconButton';
import { Skeleton } from '../ui/Skeleton';
import { UserAvatar } from '../ui/UserAvatar';
import { CommunityPhotos } from './CommunityPhotos';
import { CommunityText } from './CommunityText';
import { CommunityTextForm } from './CommunityTextForm';

interface CommunityCommentsProps {
    postId: string;
    currentUserId: string;
    onOpenProfile(userId: string): void;
}

export const CommunityComments: React.FC<CommunityCommentsProps> = ({ postId, currentUserId, onOpenProfile }) => {
    const client = useQueryClient();
    const [editingId, setEditingId] = useState<string | null>(null);
    const [deleting, setDeleting] = useState<CommunityComment | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const { data: comments, isLoading, error, refetch } = useQuery({
        queryKey: ['community', 'comments', postId],
        queryFn: () => dataService.getCommunityComments(postId),
        refetchOnWindowFocus: true,
        refetchInterval: COMMUNITY_REFRESH_MS,
    });

    /** A quantidade aparece também no cartão. */
    const refresh = () => {
        void client.invalidateQueries({ queryKey: ['community', 'comments', postId] });
        void client.invalidateQueries({ queryKey: ['community', 'post-detail', postId] });
        void client.invalidateQueries({ queryKey: ['community', 'feed'] });
    };

    const save = async (comment: { id?: string; body: string; mentionIds: string[]; photos?: string[] }) => {
        await dataService.saveCommunityComment({ postId, ...comment });
        setEditingId(null);
        refresh();
    };

    const remove = async () => {
        setIsDeleting(true);
        try {
            await dataService.deleteCommunityComment(deleting!.id);
            setDeleting(null);
            refresh();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Não foi possível excluir. Tente de novo.');
        } finally {
            setIsDeleting(false);
        }
    };

    return (
        <section aria-label="Comentários" className="flex flex-col gap-4">
            <CommunityTextForm
                label="Escreva um comentário"
                placeholder="Escreva um comentário. Use @ para mencionar"
                submitLabel="Comentar"
                postId={postId}
                rows={2}
                photosUserId={currentUserId}
                validate={getCommentError}
                onSubmit={(body, mentionIds, photos) => save({ body, mentionIds, photos })}
            />

            {isLoading && <Skeleton count={3} height={48} variant="rectangular" />}
            {error && !comments && <EmptyState icon="cloud_off" message={error.message} action={{ label: 'Tentar de novo', onClick: () => void refetch() }} />}
            {comments?.length === 0 && <p className="py-4 text-center text-label text-fg-muted">Nenhum comentário ainda</p>}

            <ul className="flex flex-col gap-4">
                {comments?.map(comment => (
                    <li key={comment.id} className="flex items-start gap-3">
                        <button
                            type="button"
                            aria-label={`Ver perfil de ${comment.author.name}`}
                            onClick={() => onOpenProfile(comment.author.id)}
                            className="relative shrink-0 rounded-full after:absolute after:-inset-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                        >
                            <UserAvatar src={comment.author.avatarUrl ?? undefined} name={comment.author.name} size="xs" visitOpen={false} />
                        </button>
                        <div className="min-w-0 flex-1">
                            <p className="text-caption text-fg-muted">
                                <span className="text-label font-semibold text-fg">{comment.author.name}</span>
                                {' · '}{formatRelativeTime(parseBrazilDate(comment.createdAt))}{comment.editedAt && ' · editado'}
                            </p>
                            {editingId === comment.id ? (
                                <CommunityTextForm
                                    label="Editar comentário"
                                    submitLabel="Salvar"
                                    postId={postId}
                                    rows={2}
                                    initialBody={comment.body}
                                    initialMentions={comment.mentions}
                                    validate={length => getCommentError(length, comment.photos.length)}
                                    onCancel={() => setEditingId(null)}
                                    onSubmit={(body, mentionIds) => save({ id: comment.id, body, mentionIds })}
                                />
                            ) : comment.body && <CommunityText body={comment.body} mentions={comment.mentions} onOpenProfile={onOpenProfile} />}
                            <CommunityPhotos photos={comment.photos} authorName={comment.author.name} small />
                            {!comment.canEdit && ( // só o autor edita
                                <ReportContentButton
                                    subject={`comentário de ${comment.author.name}`}
                                    onReport={(reason, comments) => dataService.reportCommunityContent({ target: { commentId: comment.id }, reason, comments })}
                                />
                            )}
                        </div>
                        {editingId !== comment.id && (
                            <div className="flex shrink-0 gap-2">
                                {comment.canEdit && <IconButton icon="edit" ariaLabel={`Editar comentário de ${comment.author.name}`} onClick={() => setEditingId(comment.id)} />}
                                {comment.canDelete && <IconButton icon="delete" variant="danger" ariaLabel={`Excluir comentário de ${comment.author.name}`} onClick={() => setDeleting(comment)} />}
                            </div>
                        )}
                    </li>
                ))}
            </ul>

            <ConfirmDeleteModal
                isOpen={!!deleting}
                onClose={() => setDeleting(null)}
                onConfirm={remove}
                title="Excluir comentário?"
                description="O comentário deixa de aparecer para todos. Não dá para desfazer."
                confirmText="Excluir comentário"
                cancelText="Cancelar"
                isLoading={isDeleting}
            />
        </section>
    );
};
