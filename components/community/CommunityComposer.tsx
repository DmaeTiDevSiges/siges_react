import React, { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useChosenPhotos } from '../../hooks/useChosenPhotos';
import { useCommunityRules } from '../../hooks/useCommunityRules';
import { dataService } from '../../services/dataService';
import { newOfflineUuid } from '../../services/offline/offlineUuid';
import type { User } from '../../types';
import type { CommunityAudience, CommunityMention } from '../../types/community';
import { countChars, getAudienceOptions, getMentionIds, getPostError, MAX_POST_LENGTH } from '../../utils/communityRules';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { AddPhotoButton, ChosenPhotos } from './ChosenPhotos';
import { CommunityPills } from './CommunityPills';
import { GroupPicker, useGroupAudience } from './GroupPicker';
import { MentionTextarea } from './MentionTextarea';

interface CommunityComposerProps {
    currentUser: User;
    isOpen: boolean;
    /** Fechar sem publicar guarda o rascunho enquanto a tela estiver aberta. */
    onClose: () => void;
}

export const CommunityComposer: React.FC<CommunityComposerProps> = ({ currentUser, isOpen, onClose }) => {
    const client = useQueryClient();
    const audienceOptions = getAudienceOptions(currentUser);
    const [chosenAudience, setChosenAudience] = useState<CommunityAudience | null>(null);
    const [body, setBody] = useState('');
    const [mentions, setMentions] = useState<CommunityMention[]>([]);
    const chosen = useChosenPhotos();
    const { photos } = chosen;
    const [error, setError] = useState<string | null>(null);
    const [progress, setProgress] = useState<string | null>(null);
    const clientUuid = useRef(newOfflineUuid());
    const rules = useCommunityRules();

    const audience = chosenAudience ?? audienceOptions[0].value;
    const isGroup = audience === 'GROUP';
    const group = useGroupAudience(isOpen && isGroup);
    const target = isGroup ? { audience, visibleUserIds: group.viewerIds } : { audience };
    const isSending = progress !== null;

    const changeAudience = (next: CommunityAudience) => {
        setChosenAudience(next);
        setError(null);
    };

    const reset = () => {
        clientUuid.current = newOfflineUuid();
        setChosenAudience(null);
        group.select('');
        setBody('');
        setMentions([]);
        chosen.clear();
    };

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        const problem = getPostError({ body, photosCount: photos.length, kind: 'POST', praisedUserId: null })
            ?? (isGroup ? group.problem : null);
        setError(problem);
        if (!problem) rules.requireAcceptance(() => void publish());
    };

    const publish = async () => {
        try {
            const paths = await chosen.upload(currentUser.id, setProgress);
            setProgress('Publicando…');
            await dataService.createCommunityPost({
                clientUuid: clientUuid.current, kind: 'POST', audience, body, photos: paths, praisedUserId: null, mentionIds: getMentionIds(body, mentions),
                ...(isGroup ? { visibleUserIds: group.viewerIds } : {}),
            });
            reset();
            toast.success('Postagem enviada.');
            void client.invalidateQueries({ queryKey: ['community', 'feed'] });
            onClose();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Não foi possível publicar. Tente de novo.');
        } finally {
            setProgress(null);
        }
    };

    const length = countChars(body);

    return (
        <Modal isOpen={isOpen} onClose={isSending ? () => {} : onClose} title="Nova postagem" maxWidth="lg" compact closeOnBackdrop={false}>
            <form onSubmit={submit} className="flex flex-col gap-4 text-left">
                <div className="flex flex-col gap-1">
                    <p className="text-label text-fg-muted">Quem pode ver</p>
                    <CommunityPills label="Quem pode ver" options={audienceOptions} value={audience} disabled={isSending} onChange={changeAudience} />
                    {isGroup && <GroupPicker choice={group} disabled={isSending} />}
                </div>

                <div>
                    <MentionTextarea
                        label="Texto da postagem"
                        placeholder="O que você quer compartilhar? Use @ para mencionar"
                        rows={4}
                        value={body}
                        onChange={setBody}
                        mentions={mentions}
                        onMentionsChange={setMentions}
                        target={target}
                        disabled={isSending}
                    />
                    <p className={`mt-1 text-right text-caption tabular-nums ${length > MAX_POST_LENGTH ? 'text-danger-strong' : 'text-fg-muted'}`}>
                        {length}/{MAX_POST_LENGTH}
                    </p>
                </div>

                <ChosenPhotos photos={photos} disabled={isSending} onRemove={chosen.remove} />

                {error && <p role="alert" className="text-label text-danger-strong">{error}</p>}
                <p role="status" className="sr-only">{progress}</p>

                <div className="flex items-center justify-between gap-2">
                    <AddPhotoButton count={photos.length} disabled={isSending} onAdd={files => { chosen.add(files); setError(null); }} />
                    {/* Desligado já no primeiro toque: o segundo não cria outra. */}
                    <Button type="submit" disabled={isSending}>{progress ?? 'Publicar'}</Button>
                </div>
            </form>

            {rules.modal}
        </Modal>
    );
};
