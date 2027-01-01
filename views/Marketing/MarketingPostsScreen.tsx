/** Divulgações: rascunhos e publicados do assistente de divulgação (permissão marketing_posts). */
import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { usePermissions } from '../../contexts/PermissionsContext';
import { dataService } from '../../services/dataService';
import { COMMUNITY_POST_PATH, type MarketingPost } from '../../services/marketing/marketingPostsService';
import type { OrderVisitAssetView } from '../../types';
import { formatDateInBrazil } from '../../utils/formatters';
import { getReleaseBlockers, MARKETING_CHANNEL_LABEL } from '../../utils/marketingRules';
import { MarketingPostEditor } from '../../components/marketing/MarketingPostEditor';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ConfirmDeleteModal } from '../../components/ui/ConfirmDeleteModal';
import { EmptyState } from '../../components/ui/EmptyState';
import { Input } from '../../components/ui/Input';
import { Loading } from '../../components/ui/Loading';
import { Modal } from '../../components/ui/Modal';
import { TabsBar } from '../../components/ui/TabsBar';

const errorText = (error: unknown, fallback: string) => (error instanceof Error && error.message) || fallback;

export const MarketingPostsScreen: React.FC<{ onOpenCommunityPost: (id: string) => void }> = ({ onOpenCommunityPost }) => {
    const { canView } = usePermissions();
    const canPromote = canView('marketing_posts');
    const queryClient = useQueryClient();
    const posts = useQuery({ queryKey: ['marketing-posts'], queryFn: () => dataService.getMarketingPosts(), enabled: canPromote });
    const [tab, setTab] = useState<MarketingPost['status']>('draft');
    const [editing, setEditing] = useState<{ post: MarketingPost; asset: OrderVisitAssetView } | null>(null);
    const [publishing, setPublishing] = useState<MarketingPost | null>(null);
    const [deleting, setDeleting] = useState<MarketingPost | null>(null);
    const [link, setLink] = useState('');
    const [linkError, setLinkError] = useState('');
    const [busy, setBusy] = useState(false);

    if (!canPromote) return <EmptyState icon="lock" message="Seu perfil não tem permissão para divulgar." />;

    const run = async (action: () => Promise<void>, fallback: string) => {
        setBusy(true);
        try {
            await action();
        } catch (error) {
            toast.error(errorText(error, fallback));
        } finally {
            setBusy(false);
        }
    };
    const refresh = () => queryClient.invalidateQueries({ queryKey: ['marketing-posts'] });

    const openDraft = (post: MarketingPost) => run(async () => {
        const asset = await dataService.getOrderVisitAssetById(post.ovaId);
        if (!asset) throw new Error('O relatório deste post não foi encontrado.');
        setEditing({ post, asset });
    }, 'Não foi possível abrir o rascunho.');

    const startPublish = (post: MarketingPost) => {
        if (getReleaseBlockers({ ...post, sensitive: [] }).length) {
            toast.error('Abra o rascunho e conclua a conferência antes de publicar.');
            return;
        }
        setLink('');
        setLinkError('');
        setPublishing(post);
    };
    const publish = () => {
        if (!/^https:\/\/\S+$/.test(link.trim())) {
            setLinkError('Informe o link do post, começando com https://');
            return;
        }
        void run(async () => {
            await dataService.publishMarketingPost(publishing!.id, link.trim());
            setPublishing(null);
            toast.success('Post marcado como publicado.');
            await refresh();
        }, 'Não foi possível salvar.');
    };
    /** Publicação na Comunidade deste registro, se houver. */
    const communityPostId = (post: MarketingPost | null) => COMMUNITY_POST_PATH.exec(post?.publishedUrl ?? '')?.[1];
    const remove = () => run(async () => {
        const communityId = communityPostId(deleting);
        // Primeiro o post: se a pessoa não puder excluí-lo, o registro continua.
        if (communityId) await dataService.deleteCommunityPost(communityId);
        await dataService.deleteMarketingPost(deleting!.id);
        setDeleting(null);
        await refresh();
    }, 'Não foi possível excluir.');

    const all = posts.data ?? [];
    const shown = all.filter(p => p.status === tab);

    return (
        <div className="mx-auto w-full max-w-4xl space-y-4 p-4">
            <TabsBar
                tabs={[
                    { id: 'draft', label: 'Rascunhos', count: all.filter(p => p.status === 'draft').length },
                    { id: 'published', label: 'Publicados', count: all.filter(p => p.status === 'published').length },
                ]}
                activeTab={tab}
                onTabChange={id => setTab(id as MarketingPost['status'])}
            />

            {posts.isLoading && <Loading size="sm" />}
            {posts.isError && (
                <EmptyState icon="error" message="Não foi possível carregar as divulgações." action={{ label: 'Tentar de novo', onClick: () => void posts.refetch() }} />
            )}
            {posts.isSuccess && shown.length === 0 && (
                <EmptyState icon="campaign" message={tab === 'draft' ? 'Abra um relatório de ativo aprovado e toque em Divulgar.' : 'Nenhum post publicado ainda.'} />
            )}

            {shown.map(post => (
                <Card key={post.id}>
                    <p className="text-caption text-fg-muted">
                        {MARKETING_CHANNEL_LABEL[post.channel]} · {formatDateInBrazil(post.publishedAt ?? post.createdAt, 'date')}
                    </p>
                    <p className="mt-1 line-clamp-3 whitespace-pre-line text-body text-fg">{post.body || 'Sem texto'}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                        {post.status === 'draft' ? (
                            <>
                                <Button size="sm" disabled={busy} onClick={() => openDraft(post)}>Abrir</Button>
                                {/* O da Comunidade é publicado pelo próprio editor. */}
                                {post.channel !== 'community' && (
                                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => startPublish(post)}>Marcar como publicado</Button>
                                )}
                            </>
                        ) : post.channel === 'community' ? canView('community') && (
                            <Button size="sm" variant="ghost" onClick={() => onOpenCommunityPost(communityPostId(post)!)}>Ver post</Button>
                        ) : (
                            <a href={post.publishedUrl ?? undefined} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center px-2 text-label text-brand">
                                Ver post
                            </a>
                        )}
                        <Button size="sm" variant="danger" disabled={busy} onClick={() => setDeleting(post)}>Excluir</Button>
                    </div>
                </Card>
            ))}

            {editing && <MarketingPostEditor asset={editing.asset} post={editing.post} onClose={() => setEditing(null)} />}

            <Modal isOpen={!!publishing} onClose={() => setPublishing(null)} title="Marcar como publicado" closeOnBackdrop={false}>
                <div className="space-y-4">
                    <Input label="Link do post" type="url" placeholder="https://" value={link} error={linkError} onChange={e => { setLink(e.target.value); setLinkError(''); }} />
                    <Button fullWidth loading={busy} onClick={publish}>Salvar</Button>
                </div>
            </Modal>

            <ConfirmDeleteModal
                isOpen={!!deleting} onClose={() => setDeleting(null)} onConfirm={remove} isLoading={busy}
                title="Excluir divulgação" description={communityPostId(deleting)
                    ? 'O post também sai da Comunidade, com os comentários e as reações.'
                    : 'O registro sai do SIGES. O post já publicado na rede social não é apagado.'}
            />
        </div>
    );
};
