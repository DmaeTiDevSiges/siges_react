import React, { useId, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { dataService } from '../../services/dataService';
import type { CommunityGroup, CommunityPerson } from '../../types/community';
import { Button } from '../ui/Button';
import { ConfirmDeleteModal } from '../ui/ConfirmDeleteModal';
import { IconButton } from '../ui/IconButton';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { UserAvatar } from '../ui/UserAvatar';
import { getPersonDetails, PeopleSuggestions, useCommunityPeople } from './PeopleSuggestions';

const MAX_GROUP_NAME = 60;
const MAX_GROUP_PEOPLE = 200;

interface GroupEditorModalProps {
    /** Sem ele, cria um grupo. */
    group?: CommunityGroup;
    onClose: () => void;
    onSaved: (id: string) => void;
    onDeleted: () => void;
}

/** Abre de dentro de um formulário: por isso não tem <form>, que enviaria o de fora. */
export const GroupEditorModal: React.FC<GroupEditorModalProps> = ({ group, onClose, onSaved, onDeleted }) => {
    const client = useQueryClient();
    const [name, setName] = useState(group?.name ?? '');
    const [chosen, setChosen] = useState<CommunityPerson[]>(group?.people ?? []);
    const [query, setQuery] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
    const [isConfirming, setIsConfirming] = useState(false);
    const listId = useId();
    const { people, isEmpty, error: peopleError } = useCommunityPeople(query, { audience: 'ALL' });
    const suggestions = people.filter(p => !chosen.some(c => c.id === p.id));

    const run = async (kind: NonNullable<typeof busy>, action: () => Promise<void>) => {
        setBusy(kind);
        setError(null);
        try {
            await action();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Não foi possível concluir. Tente de novo.');
            setIsConfirming(false);
            setBusy(null);
        }
    };

    const save = () => {
        if (!name.trim()) return setError('Dê um nome ao grupo.');
        if (!chosen.length) return setError('Escolha pelo menos uma pessoa.');
        if (chosen.length > MAX_GROUP_PEOPLE) return setError('O grupo pode ter até 200 pessoas.');
        void run('save', async () => {
            const id = await dataService.saveCommunityGroup({ id: group?.id, name: name.trim(), userIds: chosen.map(p => p.id) });
            await client.invalidateQueries({ queryKey: ['community', 'groups'] });
            toast.success('Grupo salvo.');
            onSaved(id);
        });
    };

    const remove = () => run('delete', async () => {
        await dataService.deleteCommunityGroup(group!.id);
        await client.invalidateQueries({ queryKey: ['community', 'groups'] });
        toast.success('Grupo excluído.');
        onDeleted();
    });

    return (
        <>
            <Modal isOpen onClose={busy ? () => {} : onClose} title={group ? 'Editar grupo' : 'Novo grupo'} maxWidth="md" compact closeOnBackdrop={false}>
                <div className="flex flex-col gap-4 text-left">
                    <p className="text-label text-fg-muted">
                        Só você vê este grupo.{group && ' As mudanças valem para as próximas publicações; as já feitas não mudam.'}
                    </p>
                    <Input label="Nome do grupo" placeholder="Ex.: Obras" value={name} maxLength={MAX_GROUP_NAME} autoComplete="off" onChange={e => { setName(e.target.value); setError(null); }} />
                    <div className="flex flex-col gap-2">
                        <Input label="Adicionar pessoas" placeholder="Digite um nome" value={query} autoComplete="off" onChange={e => setQuery(e.target.value)} />
                        {suggestions.length > 0 && (
                            <PeopleSuggestions id={listId} people={suggestions} onSelect={person => { setChosen([...chosen, person]); setQuery(''); setError(null); }} />
                        )}
                        {isEmpty && <p className="text-label text-fg-muted">Ninguém encontrado com esse nome.</p>}
                        {people.length > 0 && !suggestions.length && <p className="text-label text-fg-muted">Quem apareceu na busca já está no grupo. Digite outro nome.</p>}
                        {peopleError && <p role="alert" className="text-label text-danger-strong">{peopleError.message}</p>}
                    </div>
                    {chosen.length > 0 && (
                        <div className="flex flex-col gap-2">
                            <p className="text-label text-fg-muted">{chosen.length} {chosen.length === 1 ? 'pessoa' : 'pessoas'} no grupo</p>
                            <ul className="flex max-h-60 flex-col gap-1 overflow-y-auto" aria-label="Pessoas do grupo">
                                {chosen.map(person => (
                                    <li key={person.id} className="flex items-center gap-3">
                                        <UserAvatar src={person.avatarUrl ?? undefined} name={person.name} size="xs" visitOpen={false} />
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-label text-fg">{person.name}</span>
                                            <span className="block truncate text-caption text-fg-muted">{getPersonDetails(person)}</span>
                                        </span>
                                        <IconButton type="button" icon="close" ariaLabel={`Tirar ${person.name} do grupo`} onClick={() => setChosen(chosen.filter(p => p.id !== person.id))} />
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                    {error && <p role="alert" className="text-label text-danger-strong">{error}</p>}
                    <div className="flex flex-wrap justify-between gap-2">
                        {group ? <Button type="button" variant="danger" disabled={busy !== null} onClick={() => setIsConfirming(true)}>Excluir grupo</Button> : <span />}
                        <Button type="button" loading={busy === 'save'} disabled={busy !== null} onClick={save}>Salvar grupo</Button>
                    </div>
                </div>
            </Modal>
            <ConfirmDeleteModal
                isOpen={isConfirming}
                onClose={() => setIsConfirming(false)}
                onConfirm={remove}
                isLoading={busy === 'delete'}
                title="Excluir grupo?"
                description="As publicações já feitas para ele continuam visíveis para as mesmas pessoas."
            />
        </>
    );
};
