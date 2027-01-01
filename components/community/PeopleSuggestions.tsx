import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { dataService } from '../../services/dataService';
import type { CommunityAudience, CommunityPerson } from '../../types/community';
import { UserAvatar } from '../ui/UserAvatar';

/** Só aparece quem pode ver a publicação (ou que a veria, com o público escolhido). */
export type PeopleTarget = { audience: CommunityAudience; visibleUserIds?: string[] } | { postId: string };

const SEARCH_DELAY_MS = 250;

/** Pessoas para mencionar ou elogiar. `query` null = não procura. */
export const useCommunityPeople = (query: string | null, target: PeopleTarget) => {
    const [settled, setSettled] = useState(query);
    useEffect(() => {
        const timer = setTimeout(() => setSettled(query), SEARCH_DELAY_MS);
        return () => clearTimeout(timer);
    }, [query]);

    const result = useQuery({
        queryKey: ['community', 'people', target, settled],
        queryFn: () => dataService.searchCommunityPeople(settled!, target),
        enabled: query !== null && settled !== null,
    });
    const isCurrent = query !== null && settled === query;
    return { people: isCurrent ? result.data ?? [] : [], isEmpty: isCurrent && result.data?.length === 0, error: isCurrent ? result.error : null };
};

interface PeopleSuggestionsProps {
    id: string;
    people: CommunityPerson[];
    activeIndex?: number;
    onSelect: (person: CommunityPerson) => void;
}

export const getPersonDetails = (person: CommunityPerson): string =>
    [person.jobName, person.teamName, person.companyName].filter(Boolean).join(' · ');

export const PeopleSuggestions: React.FC<PeopleSuggestionsProps> = ({ id, people, activeIndex = -1, onSelect }) => (
    <ul id={id} role="listbox" aria-label="Pessoas" className="max-h-60 overflow-y-auto rounded-card border border-line bg-surface">
        {people.map((person, index) => (
            <li
                key={person.id}
                id={`${id}-${index}`}
                role="option"
                aria-selected={index === activeIndex}
                // O campo continua com o foco (e o teclado do celular aberto).
                onMouseDown={e => e.preventDefault()}
                onClick={() => onSelect(person)}
                className={`flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 hover:bg-surface-2 ${index === activeIndex ? 'bg-surface-2' : ''}`}
            >
                <UserAvatar src={person.avatarUrl ?? undefined} name={person.name} size="xs" visitOpen={false} />
                <span className="min-w-0">
                    <span className="block truncate text-label text-fg">{person.name}</span>
                    <span className="block truncate text-caption text-fg-muted">{getPersonDetails(person)}</span>
                </span>
            </li>
        ))}
    </ul>
);
