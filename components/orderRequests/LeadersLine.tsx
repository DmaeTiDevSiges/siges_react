import React from 'react';
import { CompanyAvatar } from '../ui/CompanyAvatar';
import { UserAvatar } from '../ui/UserAvatar';
import type { User } from '../../types';

export interface LeadersGroup {
    companyId: string;
    companyName: string;
    companyLogoUrl?: string;
    leaders: User[];
}

interface LeadersLineProps<G extends LeadersGroup> {
    groups: G[];
    /** Quantas equipes estão filtradas em cada empresa. */
    selectedTeamCount: (companyId: string) => number;
    loadingLeaderId: string | null;
    onFilterTeams: (companyId: string) => void;
    onOpenVisit: (leader: User) => void;
    /** Ausente quando o usuário não pode rastrear. */
    onTrack?: (group: G) => void;
}

const focusRing = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary';

/** Líderes por empresa numa linha só (estilo Novo): logo, líderes com o nome ao lado e o mapa. */
export const LeadersLine = <G extends LeadersGroup>({ groups, selectedTeamCount, loadingLeaderId, onFilterTeams, onOpenVisit, onTrack }: LeadersLineProps<G>) => (
    <>
        {groups.map((group, index) => {
            const teamCount = selectedTeamCount(group.companyId);
            const teamsLabel = `Filtrar equipes — ${group.companyName}${teamCount > 0 ? ` (${teamCount} no filtro)` : ''}`;
            const trackLabel = `Ver no mapa — ${group.companyName}`;
            return (
                <div key={group.companyId} role="group" aria-label={group.companyName} className={`flex h-11 shrink-0 items-center gap-1 ${index > 0 ? 'ml-2 border-l border-line pl-2' : ''}`}>
                    <button
                        type="button"
                        title={teamsLabel}
                        aria-label={teamsLabel}
                        onClick={() => onFilterTeams(group.companyId)}
                        className={`flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl transition-transform active:scale-95 ${focusRing}`}
                    >
                        <span className="relative">
                            <CompanyAvatar src={group.companyLogoUrl} name={group.companyName} size="xs" className={`rounded-lg! text-[11px]! ${group.companyLogoUrl ? '' : 'border'}`} />
                            {teamCount > 0 && (
                                <span className="pointer-events-none absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-white">
                                    {teamCount}
                                </span>
                            )}
                        </span>
                    </button>

                    {group.leaders.length === 0 && <span className="px-1 text-caption text-fg-muted">Nenhum</span>}
                    {group.leaders.map(leader => {
                        const name = leader.nameShort || leader.nameFull || '';
                        const isBusy = Number(leader.ovIdInProgress) > 0;
                        const isLoading = loadingLeaderId === leader.id;
                        const content = (
                            <>
                                <UserAvatar src={leader.avatarUrl} name={name} size="xs" ringWidth={2} status={isBusy ? 'busy' : 'available'} className={`[&_span]:text-[11px] ${isLoading ? 'animate-pulse' : ''}`} />
                                <span className="max-w-32 truncate text-caption font-semibold text-fg">{name}</span>
                            </>
                        );
                        return isBusy ? (
                            <button
                                key={leader.id}
                                type="button"
                                title={`${name} — em visita`}
                                aria-label={`${name}, em visita: abrir a visita`}
                                aria-busy={isLoading}
                                onClick={() => onOpenVisit(leader)}
                                className={`flex h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-1 hover:bg-surface-2 ${focusRing}`}
                            >
                                {content}
                                <span aria-hidden="true" className="material-symbols-outlined -ml-1.5 text-[18px] text-fg-muted">chevron_right</span>
                            </button>
                        ) : (
                            <div key={leader.id} title={`${name} — disponível`} className="flex h-11 shrink-0 items-center gap-1.5 px-1">
                                {content}
                                <span className="sr-only">, disponível</span>
                            </div>
                        );
                    })}

                    {onTrack && (
                        <button
                            type="button"
                            title={trackLabel}
                            aria-label={trackLabel}
                            onClick={() => onTrack(group)}
                            className={`flex h-11 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl text-fg-muted transition-colors hover:text-primary ${focusRing}`}
                        >
                            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">location_on</span>
                        </button>
                    )}
                </div>
            );
        })}
    </>
);
