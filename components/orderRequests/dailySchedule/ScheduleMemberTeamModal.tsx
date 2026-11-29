import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { DailyScheduleTeam, DailyScheduleTeamMember } from '../../../services/orders/dailyScheduleService';
import { ActionItem, Section } from './ScheduleOrderActionsModal';

export interface ScheduleMemberTarget {
    member: DailyScheduleTeamMember;
    /** cfg_teams.id da equipe atual. */
    fromTeamId: string;
}

interface ScheduleMemberTeamModalProps {
    target: ScheduleMemberTarget | null;
    teams: DailyScheduleTeam[];
    onClose: () => void;
    onSelect: (team: DailyScheduleTeam) => void;
}

/** Clique no membro: escolhe a nova equipe (alternativa ao arraste). */
export const ScheduleMemberTeamModal: React.FC<ScheduleMemberTeamModalProps> = ({ target, teams, onClose, onSelect }) => {
    useEffect(() => {
        if (!target) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [target, onClose]);

    if (!target) return null;

    // O quadro tem uma coluna por líder; aqui cada equipe aparece uma vez, com todos os líderes.
    const options = new Map<string, { team: DailyScheduleTeam; leaders: string[] }>();
    for (const team of teams) {
        if (!team.leaderId || team.teamId === target.fromTeamId) continue;
        const option = options.get(team.teamId);
        if (option) option.leaders.push(team.leaderName);
        else options.set(team.teamId, { team, leaders: [team.leaderName] });
    }
    const currentCode = teams.find(t => t.teamId === target.fromTeamId)?.code;

    return createPortal(
        <div className="fixed inset-0 z-100 flex items-end justify-center" onClick={onClose}>
            <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-300" />

            <div
                role="dialog"
                aria-modal="true"
                aria-label={`Mover ${target.member.name}`}
                className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-t-[32px] p-6 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] shadow-2xl animate-in slide-in-from-bottom duration-300"
                onClick={e => e.stopPropagation()}
            >
                <button
                    type="button"
                    onClick={onClose}
                    className="absolute top-4 right-4 w-10 h-10 flex items-center justify-center rounded-full bg-slate-100 dark:bg-white/5 text-slate-500 hover:bg-slate-200 dark:hover:bg-white/10 transition-colors"
                    aria-label="Fechar"
                >
                    <span className="material-symbols-outlined text-[20px]">close</span>
                </button>

                <div className="w-12 h-1.5 bg-slate-200 dark:bg-white/10 rounded-full mx-auto mb-6" />

                <div className="mb-6 pr-12">
                    <h3 className="text-xl font-black text-slate-900 dark:text-white tracking-tight">{target.member.name}</h3>
                    {currentCode && (
                        <p className="text-xs font-bold text-slate-400 uppercase tracking-widest truncate">Equipe atual: {currentCode}</p>
                    )}
                </div>

                <Section title="Mover para a equipe">
                    {options.size === 0 ? (
                        <p className="p-4 rounded-2xl bg-slate-50 dark:bg-white/5 text-sm font-semibold text-slate-500 dark:text-slate-400">
                            Nenhuma outra equipe disponível neste contrato.
                        </p>
                    ) : (
                        [...options.values()].map(({ team, leaders }) => (
                            <ActionItem
                                key={team.teamId}
                                icon="group"
                                label={leaders.join(', ')}
                                description={`Equipe: ${team.code}`}
                                onClick={() => onSelect(team)}
                            />
                        ))
                    )}
                </Section>
            </div>
        </div>,
        document.body,
    );
};
