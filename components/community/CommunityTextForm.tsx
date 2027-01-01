import React, { useState } from 'react';
import { useChosenPhotos } from '../../hooks/useChosenPhotos';
import { useCommunityRules } from '../../hooks/useCommunityRules';
import type { CommunityMention } from '../../types/community';
import { countChars, getMentionIds } from '../../utils/communityRules';
import { Button } from '../ui/Button';
import { AddPhotoButton, ChosenPhotos } from './ChosenPhotos';
import { MentionTextarea } from './MentionTextarea';

interface CommunityTextFormProps {
    label: string;
    submitLabel: string;
    postId: string;
    /** Devolve o que impede de enviar, ou null. */
    validate: (length: number, photosCount: number) => string | null;
    /** Se falhar, o texto e as fotos continuam no campo. */
    onSubmit: (body: string, mentionIds: string[], photos: string[]) => Promise<void>;
    onCancel?: () => void;
    initialBody?: string;
    initialMentions?: CommunityMention[];
    placeholder?: string;
    rows?: number;
    /** Quem está enviando; com ele, o campo aceita fotos. */
    photosUserId?: string;
}

/** Campo de texto com menções e envio: comentar, editar comentário e editar publicação. */
export const CommunityTextForm: React.FC<CommunityTextFormProps> = ({
    label, submitLabel, postId, validate, onSubmit, onCancel, initialBody = '', initialMentions = [], placeholder, rows, photosUserId,
}) => {
    const [body, setBody] = useState(initialBody);
    const [mentions, setMentions] = useState(initialMentions);
    const [error, setError] = useState<string | null>(null);
    const [progress, setProgress] = useState<string | null>(null);
    const chosen = useChosenPhotos();
    const isSending = progress !== null;
    const rules = useCommunityRules();

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        const problem = validate(countChars(body), chosen.photos.length);
        setError(problem);
        if (!problem) rules.requireAcceptance(() => void send());
    };

    const send = async () => {
        setProgress('');
        try {
            const photos = photosUserId ? await chosen.upload(photosUserId, setProgress) : [];
            setProgress('');
            await onSubmit(body, getMentionIds(body, mentions), photos);
            chosen.clear();
            setBody('');
            setMentions([]);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Não foi possível salvar. Tente de novo.');
        } finally {
            setProgress(null);
        }
    };

    return (
        <>
            <form onSubmit={submit} className="flex flex-col gap-2">
                <MentionTextarea
                    label={label}
                    value={body}
                    onChange={setBody}
                    mentions={mentions}
                    onMentionsChange={setMentions}
                    target={{ postId }}
                    placeholder={placeholder}
                    rows={rows}
                    error={error ?? undefined}
                    disabled={isSending}
                />
                <ChosenPhotos photos={chosen.photos} disabled={isSending} onRemove={chosen.remove} />
                <p role="status" className={progress ? 'text-right text-caption text-fg-muted' : 'sr-only'}>{progress}</p>
                <div className="flex justify-end gap-2">
                    {photosUserId && (
                        <div className="mr-auto">
                            <AddPhotoButton count={chosen.photos.length} disabled={isSending} onAdd={files => { chosen.add(files); setError(null); }} />
                        </div>
                    )}
                    {onCancel && <Button type="button" variant="ghost" disabled={isSending} onClick={onCancel}>Cancelar</Button>}
                    <Button type="submit" loading={isSending}>{submitLabel}</Button>
                </div>
            </form>
            {rules.modal}
        </>
    );
};
