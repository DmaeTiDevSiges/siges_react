import React, { useState } from 'react';
import { useCommunityRules } from '../../hooks/useCommunityRules';
import type { CommunityMention } from '../../types/community';
import { countChars, getMentionIds } from '../../utils/communityRules';
import { Button } from '../ui/Button';
import { MentionTextarea } from './MentionTextarea';

interface CommunityTextFormProps {
    label: string;
    submitLabel: string;
    postId: string;
    /** Devolve o que impede de enviar, ou null. */
    validate: (length: number) => string | null;
    /** Se falhar, o texto continua no campo. */
    onSubmit: (body: string, mentionIds: string[]) => Promise<void>;
    onCancel?: () => void;
    initialBody?: string;
    initialMentions?: CommunityMention[];
    placeholder?: string;
    rows?: number;
}

/** Campo de texto com menções e envio: comentar, editar comentário e editar publicação. */
export const CommunityTextForm: React.FC<CommunityTextFormProps> = ({
    label, submitLabel, postId, validate, onSubmit, onCancel, initialBody = '', initialMentions = [], placeholder, rows,
}) => {
    const [body, setBody] = useState(initialBody);
    const [mentions, setMentions] = useState(initialMentions);
    const [error, setError] = useState<string | null>(null);
    const [isSending, setIsSending] = useState(false);
    const rules = useCommunityRules();

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        const problem = validate(countChars(body));
        setError(problem);
        if (!problem) rules.requireAcceptance(() => void send());
    };

    const send = async () => {
        setIsSending(true);
        try {
            await onSubmit(body, getMentionIds(body, mentions));
            setBody('');
            setMentions([]);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Não foi possível salvar. Tente de novo.');
        } finally {
            setIsSending(false);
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
                <div className="flex justify-end gap-2">
                    {onCancel && <Button type="button" variant="ghost" disabled={isSending} onClick={onCancel}>Cancelar</Button>}
                    <Button type="submit" loading={isSending}>{submitLabel}</Button>
                </div>
            </form>
            {rules.modal}
        </>
    );
};
