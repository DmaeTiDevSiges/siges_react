import React, { useId, useState } from 'react';
import type { CommunityPerson } from '../../types/community';
import { IconButton } from '../ui/IconButton';
import { Input } from '../ui/Input';
import { UserAvatar } from '../ui/UserAvatar';
import { getPersonDetails, PeopleSuggestions, useCommunityPeople } from './PeopleSuggestions';

interface PeoplePickerProps {
    label: string;
    /** Quantas pessoas: "2 pessoas no grupo". */
    countLabel: (count: number) => string;
    /** "do grupo" → "Tirar Ana do grupo". */
    removeFrom: string;
    chosen: CommunityPerson[];
    onChange: (chosen: CommunityPerson[]) => void;
    /** Só procura depois que algo é digitado, para não abrir a lista em cima do formulário. */
    searchOnType?: boolean;
    disabled?: boolean;
}

/** Pesquisa pessoas da Comunidade e mostra as escolhidas. */
export const PeoplePicker: React.FC<PeoplePickerProps> = ({ label, countLabel, removeFrom, chosen, onChange, searchOnType, disabled }) => {
    const [query, setQuery] = useState('');
    const listId = useId();
    const { people, isEmpty, error } = useCommunityPeople(disabled || (searchOnType && !query.trim()) ? null : query, { audience: 'ALL' });
    const suggestions = people.filter(p => !chosen.some(c => c.id === p.id));

    return (
        <>
            <div className="flex flex-col gap-2">
                <Input
                    label={label} placeholder="Digite um nome" value={query} autoComplete="off" disabled={disabled}
                    onChange={e => setQuery(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }} // não envia o formulário de fora
                />
                {suggestions.length > 0 && (
                    <PeopleSuggestions id={listId} people={suggestions} onSelect={person => { onChange([...chosen, person]); setQuery(''); }} />
                )}
                {isEmpty && <p className="text-label text-fg-muted">Ninguém encontrado com esse nome.</p>}
                {people.length > 0 && !suggestions.length && <p className="text-label text-fg-muted">Quem apareceu na busca já foi escolhido. Digite outro nome.</p>}
                {error && <p role="alert" className="text-label text-danger-strong">{error.message}</p>}
            </div>
            {chosen.length > 0 && (
                <div className="flex flex-col gap-2">
                    <p className="text-label text-fg-muted">{countLabel(chosen.length)}</p>
                    <ul className="flex max-h-60 flex-col gap-1 overflow-y-auto" aria-label="Pessoas escolhidas">
                        {chosen.map(person => (
                            <li key={person.id} className="flex items-center gap-3">
                                <UserAvatar src={person.avatarUrl ?? undefined} name={person.name} size="xs" visitOpen={false} />
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-label text-fg">{person.name}</span>
                                    <span className="block truncate text-caption text-fg-muted">{getPersonDetails(person)}</span>
                                </span>
                                <IconButton type="button" icon="close" disabled={disabled} ariaLabel={`Tirar ${person.name} ${removeFrom}`} onClick={() => onChange(chosen.filter(p => p.id !== person.id))} />
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </>
    );
};
