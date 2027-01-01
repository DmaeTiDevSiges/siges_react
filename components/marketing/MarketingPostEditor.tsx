/** Assistente de divulgação: monta o post de um relatório de ativo aprovado (permissão marketing_posts). */
import React, { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '../../contexts/AuthContext';
import { usePermissions } from '../../contexts/PermissionsContext';
import { uploadCommunityPhoto } from '../../services/community/communityPhotos';
import { dataService } from '../../services/dataService';
import type { MarketingPost } from '../../services/marketing/marketingPostsService';
import type { OrderVisitAssetView } from '../../types';
import type { CommunityAudience } from '../../types/community';
import { copyText } from '../../utils/clipboard';
import { countChars, getAudienceOptions, MAX_POST_LENGTH, splitServicePlace } from '../../utils/communityRules';
import { FileUtils } from '../../utils/FileUtils';
import { dataUrlToBlob } from '../../utils/imageClipboard';
import { composeMarketingImage } from '../../utils/marketingImage';
import {
    buildBrief, canDismiss, findSensitive, getReleaseBlockers, getSensitiveTerms, getServicePlace, isReleasedCode, MARKETING_CHANNEL_LABEL,
    type MarketingChannel, type MarketingChecks,
} from '../../utils/marketingRules';
import { CommunityPills } from '../community/CommunityPills';
import { GroupPicker, useGroupAudience } from '../community/GroupPicker';
import { ServicePlace } from '../community/ServicePlace';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';
import { Textarea } from '../ui/Textarea';
import { CommunityPublishButton } from './CommunityPublishButton';
import { TeamMembersPicker, useCommunityTeam } from './TeamMembersPicker';

interface Props {
    asset: OrderVisitAssetView;
    /** Rascunho a continuar; sem ele, começa um post novo. */
    post?: MarketingPost;
    onClose: () => void;
}

/** Por enquanto só a Comunidade. Para voltar a oferecer as redes sociais, inclua 'linkedin' e 'instagram'. */
const CHANNELS: MarketingChannel[] = ['community'];
/** Um rascunho vira uma só publicação: repetir o envio, mesmo depois de reabrir, não cria outra. */
const communityUuid = (postId: string) => `6d61726b-6574-4000-8000-${postId.padStart(12, '0')}`;
const NO_CHECKS: MarketingChecks = { clientAuthorized: false, teamAuthorized: false, ppeOk: false, photosSafe: false };
const ALL_CHECKS: MarketingChecks = { clientAuthorized: true, teamAuthorized: true, ppeOk: true, photosSafe: true };
const CHECKS: { key: keyof MarketingChecks; label: string }[] = [
    { key: 'clientAuthorized', label: 'O cliente autorizou a divulgação' },
    { key: 'teamAuthorized', label: 'A equipe autorizou o uso da imagem' },
    { key: 'ppeOk', label: 'O EPI está correto nas fotos' },
    { key: 'photosSafe', label: 'Não há nada sensível nas fotos' },
];

const errorText = (error: unknown, fallback: string) => (error instanceof Error && error.message) || fallback;

/** A foto salva só vale se ainda estiver no relatório. */
const pickPhoto = (photos: string[], saved?: string | null) => (saved && photos.includes(saved) ? saved : photos[0] ?? null);

const Section: React.FC<{ title: string; aside?: React.ReactNode; children: React.ReactNode }> = ({ title, aside, children }) => (
    <section className="space-y-3">
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
            <h4 className="text-headline text-fg">{title}</h4>
            {aside}
        </div>
        {children}
    </section>
);

const CheckRow: React.FC<{ label: string; checked: boolean; onChange: (checked: boolean) => void }> = ({ label, checked, onChange }) => (
    <label className="flex min-h-12 cursor-pointer items-center gap-3 py-2 text-label text-fg">
        <input type="checkbox" className="h-5 w-5 shrink-0 rounded accent-brand" checked={checked} onChange={e => onChange(e.target.checked)} />
        {label}
    </label>
);

const PhotoPicker: React.FC<{ side: 'antes' | 'depois'; photos: string[]; value: string | null; onChange: (url: string) => void }> = ({ side, photos, value, onChange }) => (
    <div className="min-w-0 space-y-2">
        <p className="text-label text-fg-muted">{side === 'antes' ? 'Antes' : 'Depois'}</p>
        {photos.length === 0 ? (
            <p className="rounded-xl bg-surface-2 p-4 text-label text-fg-muted">Este relatório não tem foto de {side}.</p>
        ) : (
            <div className="grid grid-cols-3 gap-2">
                {photos.map((url, i) => {
                    const selected = url === value;
                    return (
                        <button
                            key={url}
                            type="button"
                            aria-label={`Foto de ${side} ${i + 1}`}
                            aria-pressed={selected}
                            onClick={() => onChange(url)}
                            className={`relative aspect-square cursor-pointer overflow-hidden rounded-xl border-2 bg-surface-2 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${selected ? 'border-brand' : 'border-transparent opacity-60 hover:opacity-100'}`}
                        >
                            <img src={url} alt="" className="h-full w-full object-cover" />
                            {selected && <span className="material-symbols-outlined absolute right-1 bottom-1 rounded-full bg-surface text-[20px] text-brand" aria-hidden="true">check_circle</span>}
                        </button>
                    );
                })}
            </div>
        )}
    </div>
);

export const MarketingPostEditor: React.FC<Props> = ({ asset, post, onClose }) => {
    const queryClient = useQueryClient();
    const { currentUser } = useAuth();
    const canUseCommunity = usePermissions().canView('community') && !!currentUser;
    const beforePhotos = asset.initialPhotoUrls ?? [];
    const afterPhotos = asset.finalPhotoUrls ?? [];

    const [postId, setPostId] = useState(post?.id);
    const [form, setForm] = useState(() => {
        const beforePhotoUrl = pickPhoto(beforePhotos, post?.beforePhotoUrl);
        const afterPhotoUrl = pickPhoto(afterPhotos, post?.afterPhotoUrl);
        const samePhotos = beforePhotoUrl === (post?.beforePhotoUrl ?? null) && afterPhotoUrl === (post?.afterPhotoUrl ?? null);
        const checks = post?.checks ?? NO_CHECKS;
        return {
            channel: post?.channel ?? CHANNELS[0],
            body: post?.body ?? '',
            allowClientName: post?.allowClientName ?? false,
            beforePhotoUrl,
            afterPhotoUrl,
            checks: samePhotos ? checks : { ...checks, ppeOk: false, photosSafe: false },
        };
    });
    const formRef = useRef(form);
    formRef.current = form;
    /** Trechos que só lembram telefone ou placa e a pessoa liberou. */
    const [dismissed, setDismissed] = useState<string[]>([]);
    const [questions, setQuestions] = useState<string[]>([]);
    const [dirty, setDirty] = useState(false);
    const [busy, setBusy] = useState<'generate' | 'save' | 'image' | 'publish' | null>(null);
    const [confirm, setConfirm] = useState<'replace' | 'leave' | null>(null);

    /** Rascunho antigo de outro canal continua podendo ser concluído nele. */
    const channelOptions = [...new Set([...CHANNELS, ...(post ? [post.channel] : [])])].map(value => ({ value, label: MARKETING_CHANNEL_LABEL[value] }));
    const isCommunity = form.channel === 'community';
    const audienceOptions = getAudienceOptions(currentUser ?? {});
    const [audience, setAudience] = useState<CommunityAudience>(audienceOptions[0].value);
    const isTeamPost = isCommunity && audience === 'TEAM';
    /** Integrantes desmarcados: não veem a publicação. */
    const [hiddenUserIds, setHiddenUserIds] = useState<string[]>([]);
    const { data: team } = useCommunityTeam(isTeamPost && canUseCommunity);
    const isGroupPost = isCommunity && audience === 'GROUP';
    const group = useGroupAudience(isGroupPost && canUseCommunity);
    /** Imagem já enviada à Comunidade: a nova tentativa não manda de novo. */
    const sentImage = useRef<{ photos: string; path: string } | null>(null);

    const update = (change: Partial<typeof form>) => {
        setForm(current => ({ ...current, ...change }));
        setDirty(true);
    };
    /** Foto nova não foi conferida. */
    const updatePhoto = (change: { beforePhotoUrl: string } | { afterPhotoUrl: string }) =>
        update({ ...change, checks: { ...form.checks, ppeOk: false, photosSafe: false } });

    const terms = [...getSensitiveTerms(asset, form.allowClientName, form.channel), '[removido]'];
    const sensitive = findSensitive(form.body, terms)
        .filter(excerpt => !((dismissed.includes(excerpt) || isReleasedCode(excerpt, asset, form.channel)) && canDismiss(excerpt, terms)));
    const place = isCommunity ? getServicePlace(asset, terms) : [];
    const { unit, position } = splitServicePlace(place.join('\n'));
    const unitId = asset.beforeUnitId;
    const { data: unitInfo } = useQuery({
        queryKey: ['unit', unitId], queryFn: () => dataService.getUnitById(unitId!), enabled: !!unit && !!unitId,
    });
    /** O que vai para o post: na Comunidade, abre com o local do serviço. */
    const fullBody = place.length && form.body.trim() ? `${place.join('\n')}\n\n${form.body.trim()}` : form.body;
    const missingChecks = CHECKS.filter(({ key }) => !form.checks[key]).length;
    const blockers = [
        ...(isCommunity && !canUseCommunity ? ['Seu perfil não tem acesso à Comunidade.'] : []),
        ...(isTeamPost && team?.length && team.every(p => hiddenUserIds.includes(p.id)) ? ['Escolha pelo menos uma pessoa da equipe.'] : []),
        ...(isGroupPost && group.problem ? [group.problem] : []),
        // Os itens da conferência já estão à vista: no rodapé basta a contagem.
        ...getReleaseBlockers({ ...form, body: fullBody, sensitive, checks: ALL_CHECKS }),
        ...(missingChecks ? [missingChecks === 1 ? 'Falta 1 item da conferência.' : `Faltam ${missingChecks} itens da conferência.`] : []),
    ];
    const released = blockers.length === 0;

    const run = async (kind: NonNullable<typeof busy>, action: () => Promise<void>, fallback: string) => {
        setBusy(kind);
        try {
            await action();
        } catch (error) {
            if ((error as Error)?.name !== 'AbortError') toast.error(errorText(error, fallback));
        } finally {
            setBusy(null);
        }
    };

    const generate = () => run('generate', async () => {
        setConfirm(null);
        const draft = await dataService.generateMarketingDraft(buildBrief(asset, form));
        update({ body: draft.body });
        setQuestions(draft.questions);
    }, 'Não foi possível gerar o texto.');

    const saveDraft = async () => {
        const saved = await dataService.saveMarketingPost({
            ovaId: String(asset.id), ...form,
            // Saíram do formulário; o rascunho antigo mantém o que tinha.
            result: post?.result ?? '', duration: post?.duration ?? '',
        }, postId);
        setPostId(saved.id);
        // O que foi digitado durante o salvamento ainda não está gravado.
        if (formRef.current === form) setDirty(false);
        void queryClient.invalidateQueries({ queryKey: ['marketing-posts'] });
        return saved.id;
    };

    const save = () => run('save', async () => {
        await saveDraft();
        toast.success('Rascunho salvo em Divulgações.');
    }, 'Não foi possível salvar.');

    const copy = async () => {
        if (await copyText(form.body)) toast.success('Texto copiado.');
        else toast.error('Não foi possível copiar. Selecione o texto e copie.');
    };

    const composeImage = async () => {
        const company = asset.oCompanyId ? await dataService.getCompanyById(asset.oCompanyId) : null;
        return composeMarketingImage({
            channel: form.channel, beforeUrl: form.beforePhotoUrl!, afterUrl: form.afterPhotoUrl!,
            // Sem logo cadastrado, logoUrl é uma imagem genérica.
            logoUrl: company?.logoName ? company.logoUrl : undefined, companyName: company?.name,
        });
    };

    const shareImage = () => run('image', async () => {
        await FileUtils.shareImage(await composeImage(), `divulgacao-${form.channel}-${Date.now()}.jpg`, form.body);
    }, 'Não foi possível montar a imagem.');

    const publishToCommunity = () => run('publish', async () => {
        const id = await saveDraft();
        const photos = JSON.stringify([form.beforePhotoUrl, form.afterPhotoUrl]);
        if (sentImage.current?.photos !== photos) {
            const image = new File([dataUrlToBlob(await composeImage())], 'divulgacao.jpg', { type: 'image/jpeg' });
            sentImage.current = { photos, path: await uploadCommunityPhoto(image, currentUser!.id) };
        }
        const communityPostId = await dataService.createCommunityPost({
            clientUuid: communityUuid(id), kind: 'POST', audience, body: fullBody, photos: [sentImage.current.path], praisedUserId: null, mentionIds: [],
            hiddenUserIds: isTeamPost ? hiddenUserIds : [],
            ...(isGroupPost ? { visibleUserIds: group.viewerIds } : {}),
        });
        void queryClient.invalidateQueries({ queryKey: ['community', 'feed'] });
        try {
            await dataService.publishMarketingPost(id, `/community/post/${communityPostId}`);
        } catch {
            throw new Error('O post já está na Comunidade, mas não foi registrado em Divulgações. Toque em Publicar de novo: ele não será repetido.');
        }
        void queryClient.invalidateQueries({ queryKey: ['marketing-posts'] });
        toast.success('Publicado na Comunidade.');
        onClose();
    }, 'Não foi possível publicar na Comunidade.');

    const close = () => {
        if (busy === 'publish') return;
        if (dirty) setConfirm('leave');
        else onClose();
    };

    return (
        <>
            <Modal isOpen onClose={close} title="Divulgar serviço" maxWidth="5xl" fullScreenMobile closeOnBackdrop={false} noPadding compact>
                <fieldset disabled={busy === 'publish'} className="min-w-0">
                    <div className="grid gap-8 p-6 lg:grid-cols-5">
                        <div className="min-w-0 space-y-8 lg:col-span-3">
                            <Section title="Fotos">
                                <div className="grid gap-4 sm:grid-cols-2">
                                    <PhotoPicker side="antes" photos={beforePhotos} value={form.beforePhotoUrl} onChange={beforePhotoUrl => updatePhoto({ beforePhotoUrl })} />
                                    <PhotoPicker side="depois" photos={afterPhotos} value={form.afterPhotoUrl} onChange={afterPhotoUrl => updatePhoto({ afterPhotoUrl })} />
                                </div>
                                {isCommunity && <p className="text-caption text-fg-muted">As duas fotos escolhidas saem juntas, em uma só imagem.</p>}
                            </Section>

                            <Section
                                title="Texto"
                                aside={(
                                    <Button size="sm" variant="secondary" loading={busy === 'generate'} disabled={busy !== null} onClick={() => (form.body.trim() ? setConfirm('replace') : generate())}>
                                        <span className="material-symbols-outlined mr-2 text-[18px]" aria-hidden="true">auto_awesome</span>
                                        Gerar texto com IA
                                    </Button>
                                )}
                            >
                                <CheckRow label="Pode citar o nome do cliente" checked={form.allowClientName} onChange={allowClientName => update({ allowClientName })} />
                                {questions.length > 0 && (
                                    <div className="rounded-xl bg-warning-soft p-4 text-label text-fg">
                                        <p>Complete no texto, se souber:</p>
                                        <ul className="mt-1 list-disc pl-5">{questions.map(q => <li key={q}>{q}</li>)}</ul>
                                    </div>
                                )}
                                {place.length > 0 && (
                                    <div className="space-y-2 rounded-xl bg-surface-2 p-4">
                                        <p className="text-caption text-fg-muted">O post começa com:</p>
                                        <ServicePlace unit={unit} position={position} photoUrl={unitInfo?.imgFileName ? unitInfo.logoUrl : null} />
                                    </div>
                                )}
                                <Textarea
                                    aria-label="Texto do post" placeholder="Conte o problema, o que foi feito e como ficou." rows={8} autoGrow
                                    value={form.body} disabled={busy === 'generate'} onChange={e => update({ body: e.target.value })}
                                />
                                <div className="flex items-start justify-between gap-4 text-caption text-fg-muted">
                                    <p>Leia antes de publicar: nomes de pessoas escritos nos comentários podem não ser detectados.</p>
                                    {isCommunity && (
                                        <p className={`shrink-0 tabular-nums ${countChars(fullBody) > MAX_POST_LENGTH ? 'text-danger-strong' : ''}`}>{countChars(fullBody)}/{MAX_POST_LENGTH}</p>
                                    )}
                                </div>
                            </Section>
                        </div>

                        <div className="min-w-0 space-y-8 lg:col-span-2">
                            {channelOptions.length > 1 && (
                                <Select label="Canal" options={channelOptions} value={form.channel} onChange={e => update({ channel: e.target.value })} />
                            )}

                            {isCommunity && (
                                <Section title="Quem pode ver">
                                    <CommunityPills<CommunityAudience> label="Quem pode ver" options={audienceOptions} value={audience} onChange={setAudience} />
                                    {isTeamPost && canUseCommunity && <TeamMembersPicker hiddenIds={hiddenUserIds} onChange={setHiddenUserIds} />}
                                    {isGroupPost && canUseCommunity && <GroupPicker choice={group} />}
                                </Section>
                            )}

                            <Section title="Conferência" aside={<span className="text-label tabular-nums text-fg-muted">{CHECKS.length - missingChecks} de {CHECKS.length}</span>}>
                                <div role="group" aria-label="Conferência" className="divide-y divide-line rounded-xl bg-surface-2 px-4">
                                    {CHECKS.map(({ key, label }) => (
                                        <CheckRow key={key} label={label} checked={form.checks[key]} onChange={checked => update({ checks: { ...form.checks, [key]: checked } })} />
                                    ))}
                                </div>
                            </Section>
                        </div>
                    </div>

                    <div className="sticky bottom-0 z-10 flex flex-col gap-3 border-t border-line bg-surface px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
                        <div role="status" className="min-w-0 text-label text-fg-muted">
                            {blockers.length > 0 && (
                                <>
                                    <ul className="max-h-20 overflow-y-auto">{blockers.map(b => <li key={b}>{b}</li>)}</ul>
                                    {sensitive.filter(excerpt => canDismiss(excerpt, terms)).map(excerpt => (
                                        <Button key={excerpt} size="sm" variant="ghost" onClick={() => setDismissed(list => [...list, excerpt])}>
                                            {excerpt} não é dado sensível
                                        </Button>
                                    ))}
                                </>
                            )}
                        </div>
                        <div className="flex shrink-0 flex-wrap justify-end gap-2">
                            <Button size="sm" className="h-11 px-3! sm:px-4!" variant="secondary" loading={busy === 'save'} disabled={busy !== null} onClick={save}>Salvar rascunho</Button>
                            {isCommunity ? (
                                <CommunityPublishButton disabled={!released || busy !== null} loading={busy === 'publish'} onPublish={publishToCommunity} />
                            ) : (
                                <>
                                    <Button size="sm" className="h-11" disabled={!released || busy !== null} onClick={copy}>Copiar texto</Button>
                                    <Button size="sm" className="h-11" loading={busy === 'image'} disabled={!released || busy !== null} onClick={shareImage}>Baixar ou compartilhar imagem</Button>
                                </>
                            )}
                        </div>
                    </div>
                </fieldset>
            </Modal>

            <Modal
                isOpen={confirm === 'replace'} onClose={() => setConfirm(null)} onConfirm={generate} type="warning"
                title="Gerar de novo?" message="O texto atual será substituído." confirmLabel="Substituir"
            />
            <Modal
                isOpen={confirm === 'leave'} onClose={() => setConfirm(null)} onConfirm={onClose} type="warning"
                title="Sair sem salvar?" message="O que você mudou neste post será perdido." confirmLabel="Sair sem salvar" cancelLabel="Continuar editando"
            />
        </>
    );
};
