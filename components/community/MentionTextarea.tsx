import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import type { CommunityMention, CommunityPerson } from '../../types/community';
import { getActiveMentionQuery } from '../../utils/communityRules';
import { Textarea } from '../ui/Textarea';
import { PeopleSuggestions, PeopleTarget, useCommunityPeople } from './PeopleSuggestions';

interface MentionTextareaProps {
    /** Nome do campo para leitores de tela. */
    label: string;
    value: string;
    onChange: (value: string) => void;
    /** Pessoas já escolhidas; use getMentionIds para saber quem continua no texto. */
    mentions: CommunityMention[];
    onMentionsChange: (mentions: CommunityMention[]) => void;
    target: PeopleTarget;
    placeholder?: string;
    rows?: number;
    error?: string;
    disabled?: boolean;
}

/** Campo de texto que sugere pessoas depois do @. */
export const MentionTextarea: React.FC<MentionTextareaProps> = ({
    label, value, onChange, mentions, onMentionsChange, target, placeholder, rows = 3, error, disabled,
}) => {
    const fieldRef = useRef<HTMLTextAreaElement>(null);
    const nextCaret = useRef<number | null>(null);
    const listId = useId();
    const [caret, setCaret] = useState(0);
    const [isDismissed, setIsDismissed] = useState(false);
    const [activeIndex, setActiveIndex] = useState(0);

    const query = isDismissed || disabled ? null : getActiveMentionQuery(value, caret);
    const { people } = useCommunityPeople(query, target);
    const isOpen = people.length > 0;
    const active = Math.min(activeIndex, people.length - 1);

    useLayoutEffect(() => {
        if (nextCaret.current === null) return;
        fieldRef.current?.setSelectionRange(nextCaret.current, nextCaret.current);
        nextCaret.current = null;
    }, [value]);

    const select = (person: CommunityPerson) => {
        const before = `${value.slice(0, caret - query!.length - 1)}@${person.name} `;
        nextCaret.current = before.length;
        setCaret(before.length);
        // Nomes iguais: vale a última pessoa escolhida.
        onMentionsChange([...mentions.filter(m => m.name !== person.name), { id: person.id, name: person.name }]);
        onChange(before + value.slice(caret));
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (!isOpen || e.nativeEvent.isComposing) return;
        if (e.key === 'ArrowDown') setActiveIndex((active + 1) % people.length);
        else if (e.key === 'ArrowUp') setActiveIndex((active - 1 + people.length) % people.length);
        else if (e.key === 'Enter' || e.key === 'Tab') select(people[active]);
        else if (e.key === 'Escape') setIsDismissed(true); // fecha só a lista, não a janela
        else return;
        e.preventDefault();
    };

    return (
        <div className="flex flex-col gap-2">
            <Textarea
                ref={fieldRef}
                aria-label={label}
                aria-autocomplete="list"
                aria-controls={isOpen ? listId : undefined}
                aria-activedescendant={isOpen ? `${listId}-${active}` : undefined}
                autoGrow
                rows={rows}
                value={value}
                placeholder={placeholder}
                error={error}
                disabled={disabled}
                onChange={e => {
                    setCaret(e.target.selectionStart);
                    setIsDismissed(false);
                    setActiveIndex(0);
                    onChange(e.target.value);
                }}
                onSelect={e => setCaret(e.currentTarget.selectionStart)}
                onKeyDown={handleKeyDown}
                onBlur={() => setIsDismissed(true)}
            />
            {isOpen && <PeopleSuggestions id={listId} people={people} activeIndex={active} onSelect={select} />}
        </div>
    );
};
