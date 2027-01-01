import React, { useEffect, useId, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useCommunityRules } from '../../hooks/useCommunityRules';
import { uploadCommunityPhoto } from '../../services/community/communityPhotos';
import { dataService } from '../../services/dataService';
import { newOfflineUuid } from '../../services/offline/offlineUuid';
import type { User } from '../../types';
import type { CommunityAudience, CommunityMention, CommunityPerson, CommunityPostKind } from '../../types/community';
import { countChars, getAudienceOptions, getMentionIds, getPostError, MAX_PHOTOS, MAX_POST_LENGTH } from '../../utils/communityRules';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { ImageUploadSheet } from '../ui/ImageUploadSheet';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { CommunityPills } from './CommunityPills';
import { GroupPicker, useGroupAudience } from './GroupPicker';
import { MentionTextarea } from './MentionTextarea';
import { PeopleSuggestions, useCommunityPeople } from './PeopleSuggestions';

interface ChosenPhoto {
    id: string;
    file: File;
    previewUrl: string;
    /** Já enviada: a nova tentativa não manda de novo. */
    path?: string;
}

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
    const [photos, setPhotos] = useState<ChosenPhoto[]>([]);
    const [isPhotoSheetOpen, setIsPhotoSheetOpen] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [progress, setProgress] = useState<string | null>(null);
    const clientUuid = useRef(newOfflineUuid());
    const galleryRef = useRef<HTMLInputElement>(null);
    const cameraRef = useRef<HTMLInputElement>(null);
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

    const currentPhotos = useRef(photos);
    currentPhotos.current = photos;
    useEffect(() => () => currentPhotos.current.forEach(photo => URL.revokeObjectURL(photo.previewUrl)), []);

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

    const addPhotos = (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files ?? []);
        e.target.value = ''; // permite escolher a mesma foto outra vez
        const room = MAX_PHOTOS - photos.length;
        if (files.length > room) toast.info('Adicione até 4 fotos.');
        setPhotos([...photos, ...files.slice(0, room).map(file => ({ id: newOfflineUuid(), file, previewUrl: URL.createObjectURL(file) }))]);
        setError(null);
    };

    const removePhoto = (photo: ChosenPhoto) => {
        URL.revokeObjectURL(photo.previewUrl);
        setPhotos(photos.filter(p => p.id !== photo.id));
    };

    const reset = () => {
        photos.forEach(photo => URL.revokeObjectURL(photo.previewUrl));
        clientUuid.current = newOfflineUuid();
        setKind('POST');
        setChosenAudience(null);
        group.select('');
        setBody('');
        setMentions([]);
        setPraised(null);
        setPersonQuery('');
        setPhotos([]);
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
            const paths: string[] = [];
            // Uma de cada vez: preparar várias fotos juntas pesa em celular simples.
            for (const [index, photo] of photos.entries()) {
                setProgress(`Enviando foto ${index + 1} de ${photos.length}…`);
                const path = photo.path ?? await uploadCommunityPhoto(photo.file, currentUser.id);
                setPhotos(list => list.map(p => (p.id === photo.id ? { ...p, path } : p)));
                paths.push(path);
            }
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

                {photos.length > 0 && (
                    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {photos.map((photo, index) => (
                            <li key={photo.id} className="relative aspect-square overflow-hidden rounded-card bg-surface-2">
                                <img src={photo.previewUrl} alt={`Foto escolhida ${index + 1}`} className="h-full w-full object-cover" />
                                <IconButton
                                    type="button"
                                    icon="close"
                                    variant="danger"
                                    ariaLabel={`Remover foto ${index + 1}`}
                                    disabled={isSending}
                                    onClick={() => removePhoto(photo)}
                                    className="absolute top-1 right-1"
                                />
                            </li>
                        ))}
                    </ul>
                )}
                <input ref={galleryRef} type="file" accept="image/*" multiple hidden aria-label="Escolher fotos da galeria" onChange={addPhotos} />
                <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden aria-label="Tirar foto" onChange={addPhotos} />

                {error && <p role="alert" className="text-label text-danger-strong">{error}</p>}
                <p role="status" className="sr-only">{progress}</p>

                <div className="flex items-center justify-between gap-2">
                    <Button type="button" variant="secondary" disabled={isSending || photos.length >= MAX_PHOTOS} onClick={() => setIsPhotoSheetOpen(true)}>
                        <span className="material-symbols-outlined mr-2 text-[20px]" aria-hidden="true">add_a_photo</span>
                        Adicionar foto
                    </Button>
                    {/* Desligado já no primeiro toque: o segundo não cria outra. */}
                    <Button type="submit" disabled={isSending}>{progress ?? 'Publicar'}</Button>
                </div>
            </form>

            {rules.modal}
            <ImageUploadSheet
                isOpen={isPhotoSheetOpen}
                onClose={() => setIsPhotoSheetOpen(false)}
                onSelectGallery={() => galleryRef.current?.click()}
                onTakeCamera={() => cameraRef.current?.click()}
                title="Adicionar foto"
            />
        </Modal>
    );
};
