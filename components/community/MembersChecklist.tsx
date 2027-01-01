import React from 'react';
import type { CommunityTeammate } from '../../types/community';
import { UserAvatar } from '../ui/UserAvatar';

interface MembersChecklistProps {
    label: string;
    people: CommunityTeammate[];
    /** Quem foi desmarcado: não vê a publicação. */
    hiddenIds: string[];
    onChange: (hiddenIds: string[]) => void;
    disabled?: boolean;
}

/** Todos marcados; desmarcar tira a pessoa de quem vê. */
export const MembersChecklist: React.FC<MembersChecklistProps> = ({ label, people, hiddenIds, onChange, disabled }) => {
    const isHidden = (id: string) => hiddenIds.includes(id);
    return (
        <div className="space-y-2">
            <p role="status" className="text-caption text-fg-muted">
                {people.filter(p => !isHidden(p.id)).length} de {people.length} {people.length === 1 ? 'pessoa vai' : 'pessoas vão'} ver
            </p>
            <div role="group" aria-label={label} className="flex max-h-64 flex-wrap gap-2 overflow-y-auto p-1">
                {people.map(person => {
                    const hidden = isHidden(person.id);
                    return (
                        <label
                            key={person.id}
                            className={`flex w-20 flex-col items-center gap-1 rounded-xl p-1 focus-within:ring-2 focus-within:ring-brand/40 ${person.alwaysSees ? '' : 'cursor-pointer'}`}
                        >
                            <input
                                type="checkbox"
                                className="sr-only"
                                aria-label={person.name}
                                checked={!hidden}
                                disabled={disabled || person.alwaysSees}
                                onChange={() => onChange(hidden ? hiddenIds.filter(id => id !== person.id) : [...hiddenIds, person.id])}
                            />
                            <span className="relative">
                                <span className={hidden ? 'block opacity-40 grayscale' : 'block'}>
                                    <UserAvatar src={person.avatarUrl ?? undefined} name={person.name} visitOpen={false} />
                                </span>
                                {!hidden && (
                                    <span className="material-symbols-outlined absolute -right-1 -bottom-1 rounded-full bg-surface text-[20px] text-brand" aria-hidden="true">check_circle</span>
                                )}
                            </span>
                            <span className={`line-clamp-2 w-full text-center text-caption ${hidden ? 'text-fg-muted line-through' : 'text-fg'}`}>{person.name}</span>
                        </label>
                    );
                })}
            </div>
            {people.some(p => p.alwaysSees) && <p className="text-caption text-fg-muted">Administradores sempre veem.</p>}
        </div>
    );
};
