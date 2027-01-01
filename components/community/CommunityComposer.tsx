import React, { useId, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useChosenPhotos } from '../../hooks/useChosenPhotos';
import { useCommunityRules } from '../../hooks/useCommunityRules';
import { dataService } from '../../services/dataService';
import { newOfflineUuid } from '../../services/offline/offlineUuid';
import type { User } from '../../types';
import type { CommunityAudience, CommunityMention, CommunityPerson, CommunityPostKind } from '../../types/community';
import { countChars, getAudienceOptions, getMentionIds, getPostError, MAX_POST_LENGTH } from '../../utils/communityRules';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { AddPhotoButton, ChosenPhotos } from './ChosenPhotos';
import { CommunityPills } from './CommunityPills';
import { GroupPicker, useGroupAudience } from './GroupPicker';
import { MentionTextarea } from './MentionTextarea';
import { PeopleSuggestions, useCommunityPeople } from './PeopleSuggestions';

const KINDS: { value: CommunityPostKind; label: string }[] = [{ value: 'POST', label: 'Publicação' }, { value: 'PRAISE', label: 'Elogio' }];

const cannotSee = (name: string) => `${name} não vê publicações para esse público. Escolha outra pessoa.`;

interface CommunityComposerProps {
    currentUser: User;
    isOpen: boolean;
    /** Fechar sem publicar guarda o rascunho enquanto a tela estiver aberta. */
    onClose: () => void;
}

export const CommunityComposer: React.FC<CommunityComposerProps> = ({ currentUser, isOpen, onClose }) => {
    const client = useQueryClient();
    const audienceOptions = getAudienceOptions(currentUser);
    const [kind, setKind] = useState<CommunityPostKind>('POST');
    const [chosenAudience, setChosenAudience] = useState<CommunityAudience | null>(null);
    const [body, setBody] = useState('');
    const [mentions, setMentions] = useState<CommunityMention[]>([]);
    const [praised, setPraised] = useState<CommunityPerson | null>(null);
    const [personQuery, setPersonQuery] = useState('');
    const chosen = useChosenPhotos();
    const { photos } = chosen;
    const [error, setError] = useState<string | null>(null);
    const [progress, setProgress] = useState<string | null>(null);
    const clientUuid = useRef(newOfflineUuid());
    const peopleListId = useId();
    const rules = useCommunityRules();

    const audience = chosenAudience ?? audienceOptions[0].value;
    const latestAudience = useRef(audience);
    latestAudience.current = audience;
    const isGroup = audience === 'GROUP';
    const group = useGroupAudience(isOpen && isGroup);
    const target = isGroup ? { audience, visibleUserIds: group.viewerIds } : { audience };
    const isSending = progress !== null;
    const isPraise = kind === 'PRAISE';
    const { people, isEmpty, error: peopleError } = useCommunityPeople(isOpen && isPraise && !praised ? personQuery : null, target);

    const changeAudience = async (next: CommunityAudience) => {
        setChosenAudience(next);
        setError(null);
        // No grupo, quem vê depende de quem ficar marcado: confere ao publicar.
        if (!praised || next === 'GROUP') return;
        try {
            const allowed = await dataService.searchCommunityPeople(praised.name, { audience: next });
            if (latestAudience.current !== next || allowed.some(person => person.id === praised.id)) return;
            setPraised(current => (current?.id === praised.id ? null : current));
            setError(cannotSee(praised.name));
        } catch {
            // Sem resposta, mantém a pessoa: o banco confere de novo ao publicar.
        }
    };

    const reset = () => {
        clientUuid.current = newOfflineUuid();
        setKind('POST');
        setChosenAudience(null);
        group.select('');
        setBody('');
        setMentions([]);
        setPraised(null);
        setPersonQuery('');
        chosen.clear();
    };

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        const praisedUserId = isPraise ? praised?.id ?? null : null;
        const problem = getPostError({ body, photosCount: photos.length, kind, praisedUserId })
            ?? (isGroup ? group.problem : null)
            ?? (isGroup && isPraise && praised && !group.viewerIds.includes(praised.id) ? cannotSee(praised.name) : null);
        setError(problem);
        if (!problem) rules.requireAcceptance(() => void publish(praisedUserId));
    };

    const publish = async (praisedUserId: string | null) => {
        try {
            const paths = await chosen.upload(currentUser.id, setProgress);
            setProgress('Publicando…');
            await dataService.createCommunityPost({
                clientUuid: clientUuid.current, kind, audience, body, photos: paths, praisedUserId, mentionIds: getMentionIds(body, mentions),
                ...(isGroup ? { visibleUserIds: group.viewerIds } : {}),
            });
            reset();
            toast.success('Publicação enviada.');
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
        <Modal isOpen={isOpen} onClose={isSending ? () => {} : onClose} title="Nova publicação" maxWidth="lg" compact closeOnBackdrop={false}>
            <form onSubmit={submit} className="flex flex-col gap-4 text-left">
                <CommunityPills label="Tipo" options={KINDS} value={kind} disabled={isSending} onChange={next => { setKind(next); setError(null); }} />

                <div className="flex flex-col gap-1">
                    <p className="text-label text-fg-muted">Quem pode ver</p>
                    <CommunityPills label="Quem pode ver" options={audienceOptions} value={audience} disabled={isSending} onChange={changeAudience} />
                    {isGroup && <GroupPicker choice={group} disabled={isSending} />}
                </div>

                {isPraise && praised && (
                    <div className="flex items-center justify-between gap-2 rounded-card bg-brand-soft px-3 py-1 text-label text-fg">
                        <span>Elogio para <strong>{praised.name}</strong></span>
                        <Button type="button" variant="ghost" size="sm" className="h-11" aria-label={`Trocar ${praised.name}`} disabled={isSending} onClick={() => setPraised(null)}>
                            Trocar
                        </Button>
                    </div>
                )}
                {isPraise && !praised && (
                    <div className="flex flex-col gap-2">
                        <Input label="Quem você quer elogiar?" value={personQuery} autoComplete="off" onChange={e => setPersonQuery(e.target.value)} />
                        {people.length > 0 && (
                            <PeopleSuggestions id={peopleListId} people={people} onSelect={person => { setPraised(person); setPersonQuery(''); setError(null); }} />
                        )}
                        {isEmpty && <p className="text-label text-fg-muted">Ninguém encontrado para esse público.</p>}
                        {peopleError && <p role="alert" className="text-label text-danger-strong">{peopleError.message}</p>}
                    </div>
                )}

                <div>
                    <MentionTextarea
                        label="Texto da publicação"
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
