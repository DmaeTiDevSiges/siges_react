/** Assistente de divulgação: monta o post de um relatório de ativo aprovado (permissão marketing_posts). */
import React, { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { dataService } from '../../services/dataService';
import type { MarketingPost } from '../../services/marketing/marketingPostsService';
import type { OrderVisitAssetView } from '../../types';
import { copyText } from '../../utils/clipboard';
import { FileUtils } from '../../utils/FileUtils';
import { composeMarketingImage } from '../../utils/marketingImage';
import {
    buildBrief, canDismiss, findSensitive, getReleaseBlockers, getSensitiveTerms, type MarketingChannel, type MarketingChecks,
} from '../../utils/marketingRules';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';
import { Textarea } from '../ui/Textarea';

interface Props {
    asset: OrderVisitAssetView;
    /** Rascunho a continuar; sem ele, começa um post novo. */
    post?: MarketingPost;
    onClose: () => void;
}

const CHANNELS = [{ value: 'linkedin', label: 'LinkedIn' }, { value: 'instagram', label: 'Instagram' }];
const NO_CHECKS: MarketingChecks = { clientAuthorized: false, teamAuthorized: false, ppeOk: false, photosSafe: false };
const CHECKS: { key: keyof MarketingChecks; label: string }[] = [
    { key: 'clientAuthorized', label: 'O cliente autorizou a divulgação' },
    { key: 'teamAuthorized', label: 'A equipe autorizou o uso da imagem' },
    { key: 'ppeOk', label: 'O EPI está correto nas fotos' },
    { key: 'photosSafe', label: 'Não há nada sensível nas fotos' },
];

const errorText = (error: unknown, fallback: string) => (error instanceof Error && error.message) || fallback;

/** A foto salva só vale se ainda estiver no relatório. */
const pickPhoto = (photos: string[], saved?: string | null) => (saved && photos.includes(saved) ? saved : photos[0] ?? null);

const CheckRow: React.FC<{ label: string; checked: boolean; onChange: (checked: boolean) => void }> = ({ label, checked, onChange }) => (
    <label className="flex items-center gap-3 min-h-11 cursor-pointer text-body text-fg">
        <input type="checkbox" className="h-5 w-5 rounded accent-brand" checked={checked} onChange={e => onChange(e.target.checked)} />
        {label}
    </label>
);

const PhotoPicker: React.FC<{ side: 'antes' | 'depois'; photos: string[]; value: string | null; onChange: (url: string) => void }> = ({ side, photos, value, onChange }) => (
    <div className="space-y-2">
        <p className="text-label text-fg-muted">Foto de {side}</p>
        {photos.length === 0 ? (
            <p className="text-label text-fg-muted">Este relatório não tem foto de {side}.</p>
        ) : (
            <div className="flex flex-wrap gap-2">
                {photos.map((url, i) => (
                    <button
                        key={url}
                        type="button"
                        aria-label={`Foto de ${side} ${i + 1}`}
                        aria-pressed={url === value}
                        onClick={() => onChange(url)}
                        className={`h-24 w-24 overflow-hidden rounded-xl border-4 ${url === value ? 'border-brand' : 'border-transparent opacity-70'}`}
                    >
                        <img src={url} alt="" className="h-full w-full object-cover" />
                    </button>
                ))}
            </div>
        )}
    </div>
);

export const MarketingPostEditor: React.FC<Props> = ({ asset, post, onClose }) => {
    const queryClient = useQueryClient();
    const beforePhotos = asset.initialPhotoUrls ?? [];
    const afterPhotos = asset.finalPhotoUrls ?? [];

    const [postId, setPostId] = useState(post?.id);
    const [form, setForm] = useState(() => {
        const beforePhotoUrl = pickPhoto(beforePhotos, post?.beforePhotoUrl);
        const afterPhotoUrl = pickPhoto(afterPhotos, post?.afterPhotoUrl);
        const samePhotos = beforePhotoUrl === (post?.beforePhotoUrl ?? null) && afterPhotoUrl === (post?.afterPhotoUrl ?? null);
        const checks = post?.checks ?? NO_CHECKS;
        return {
            channel: post?.channel ?? ('linkedin' as MarketingChannel),
            body: post?.body ?? '',
            result: post?.result ?? '',
            duration: post?.duration ?? '',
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
    const [busy, setBusy] = useState<'generate' | 'save' | 'image' | null>(null);
    const [confirm, setConfirm] = useState<'replace' | 'leave' | null>(null);

    const update = (change: Partial<typeof form>) => {
        setForm(current => ({ ...current, ...change }));
        setDirty(true);
    };
    /** Foto nova não foi conferida. */
    const updatePhoto = (change: { beforePhotoUrl: string } | { afterPhotoUrl: string }) =>
        update({ ...change, checks: { ...form.checks, ppeOk: false, photosSafe: false } });

    const terms = [...getSensitiveTerms(asset, form.allowClientName), '[removido]'];
    const sensitive = findSensitive(form.body, terms).filter(excerpt => !(dismissed.includes(excerpt) && canDismiss(excerpt, terms)));
    const blockers = getReleaseBlockers({ ...form, sensitive });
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

    const save = () => run('save', async () => {
        const saved = await dataService.saveMarketingPost({ ovaId: String(asset.id), ...form }, postId);
        setPostId(saved.id);
        // O que foi digitado durante o salvamento ainda não está gravado.
        if (formRef.current === form) setDirty(false);
        void queryClient.invalidateQueries({ queryKey: ['marketing-posts'] });
        toast.success('Rascunho salvo em Divulgações.');
    }, 'Não foi possível salvar.');

    const copy = async () => {
        if (await copyText(form.body)) toast.success('Texto copiado.');
        else toast.error('Não foi possível copiar. Selecione o texto e copie.');
    };

    const shareImage = () => run('image', async () => {
        const company = asset.oCompanyId ? await dataService.getCompanyById(asset.oCompanyId) : null;
        const image = await composeMarketingImage({
            channel: form.channel, beforeUrl: form.beforePhotoUrl!, afterUrl: form.afterPhotoUrl!,
            // Sem logo cadastrado, logoUrl é uma imagem genérica.
            logoUrl: company?.logoName ? company.logoUrl : undefined, companyName: company?.name,
        });
        await FileUtils.shareImage(image, `divulgacao-${form.channel}-${Date.now()}.jpg`, form.body);
    }, 'Não foi possível montar a imagem.');

    return (
        <>
            <Modal isOpen onClose={() => (dirty ? setConfirm('leave') : onClose())} title="Divulgar serviço" maxWidth="4xl" fullScreenMobile closeOnBackdrop={false}>
                <div className="space-y-6">
                    <div className="grid gap-4 sm:grid-cols-3">
                        <Select label="Canal" options={CHANNELS} value={form.channel} onChange={e => update({ channel: e.target.value })} />
                        <Input label="Resultado (opcional)" placeholder="Ex.: vazão voltou ao normal" value={form.result} onChange={e => update({ result: e.target.value })} />
                        <Input label="Prazo (opcional)" placeholder="Ex.: 3 dias" value={form.duration} onChange={e => update({ duration: e.target.value })} />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                        <PhotoPicker side="antes" photos={beforePhotos} value={form.beforePhotoUrl} onChange={beforePhotoUrl => updatePhoto({ beforePhotoUrl })} />
                        <PhotoPicker side="depois" photos={afterPhotos} value={form.afterPhotoUrl} onChange={afterPhotoUrl => updatePhoto({ afterPhotoUrl })} />
                    </div>

                    <div className="space-y-3">
                        <CheckRow label="Pode citar o nome do cliente" checked={form.allowClientName} onChange={allowClientName => update({ allowClientName })} />
                        <Button size="sm" variant="secondary" loading={busy === 'generate'} disabled={busy !== null} onClick={() => (form.body.trim() ? setConfirm('replace') : generate())}>
                            Gerar texto com IA
                        </Button>
                        {questions.length > 0 && (
                            <div className="rounded-xl bg-warning-soft p-4 text-label text-fg">
                                <p>Complete para o texto ficar melhor:</p>
                                <ul className="mt-1 list-disc pl-5">{questions.map(q => <li key={q}>{q}</li>)}</ul>
                            </div>
                        )}
                        <Textarea label="Texto do post" rows={8} autoGrow value={form.body} disabled={busy === 'generate'} onChange={e => update({ body: e.target.value })} />
                        <p className="text-caption text-fg-muted">Leia antes de publicar: nomes de pessoas escritos nos comentários podem não ser detectados.</p>
                    </div>

                    <fieldset>
                        <legend className="text-label text-fg-muted">Conferência</legend>
                        {CHECKS.map(({ key, label }) => (
                            <CheckRow key={key} label={label} checked={form.checks[key]} onChange={checked => update({ checks: { ...form.checks, [key]: checked } })} />
                        ))}
                    </fieldset>

                    {!released && (
                        <div role="status" className="rounded-xl bg-surface-2 p-4 text-label text-fg">
                            <p>Para liberar:</p>
                            <ul className="mt-1 list-disc pl-5">{blockers.map(b => <li key={b}>{b}</li>)}</ul>
                            <div className="mt-2 flex flex-wrap gap-2">
                                {sensitive.filter(excerpt => canDismiss(excerpt, terms)).map(excerpt => (
                                    <Button key={excerpt} size="sm" variant="ghost" onClick={() => setDismissed(list => [...list, excerpt])}>
                                        {excerpt} não é dado sensível
                                    </Button>
                                ))}
                            </div>
                        </div>
                    )}

                    <div className="flex flex-wrap gap-3">
                        <Button size="sm" variant="secondary" loading={busy === 'save'} disabled={busy !== null} onClick={save}>Salvar rascunho</Button>
                        <Button size="sm" disabled={!released || busy !== null} onClick={copy}>Copiar texto</Button>
                        <Button size="sm" loading={busy === 'image'} disabled={!released || busy !== null} onClick={shareImage}>Baixar ou compartilhar imagem</Button>
                    </div>
                </div>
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
