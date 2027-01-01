import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { dataService } from '../../services/dataService';
import { Button } from '../ui/Button';
import { Loading } from '../ui/Loading';
import { UserAvatar } from '../ui/UserAvatar';

/** Integrantes da minha equipe com acesso à Comunidade, menos eu. */
export const useCommunityTeam = (enabled: boolean) =>
    useQuery({ queryKey: ['community', 'team'], queryFn: () => dataService.getCommunityTeam(), enabled });

interface TeamMembersPickerProps {
    /** Quem foi desmarcado: não vê a publicação. */
    hiddenIds: string[];
    onChange: (hiddenIds: string[]) => void;
}

/** Todos marcados; desmarcar tira a pessoa de quem vê. */
export const TeamMembersPicker: React.FC<TeamMembersPickerProps> = ({ hiddenIds, onChange }) => {
    const { data: people, isError, refetch } = useCommunityTeam(true);

    if (isError) {
        return (
            <div role="alert" className="flex flex-wrap items-center gap-2 text-label text-danger-strong">
                Não foi possível listar a equipe.
                <Button size="sm" variant="ghost" onClick={() => void refetch()}>Tentar de novo</Button>
            </div>
        );
    }
    if (!people) return <Loading size="sm" />;
    if (!people.length) return <p className="text-label text-fg-muted">Ninguém mais da sua equipe tem acesso à Comunidade.</p>;

    const isHidden = (id: string) => hiddenIds.includes(id);
    return (
        <div className="space-y-2">
            <p role="status" className="text-caption text-fg-muted">
                {people.filter(p => !isHidden(p.id)).length} de {people.length} {people.length === 1 ? 'pessoa vai' : 'pessoas vão'} ver
            </p>
            <div role="group" aria-label="Integrantes da equipe" className="flex max-h-64 flex-wrap gap-2 overflow-y-auto p-1">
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
                                disabled={person.alwaysSees}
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
