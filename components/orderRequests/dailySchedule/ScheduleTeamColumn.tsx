import React from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import type { DailyScheduleOrder, DailyScheduleTeam, DailyScheduleTeamMember } from '../../../services/orders/dailyScheduleService';
import { SortableTeamOrderCard } from './ScheduleOrderCard';
import { OptimizedImage } from '../../ui/OptimizedImage';
import { ScheduleShiftToggles } from './ScheduleShiftToggles';
import type { ShiftType, TeamAvailability } from '../../../services/orders/dailyScheduleAvailability';
import { UserJobCode } from '../../ui/UserJobCode';
import { getInitials } from '../../../utils/formatters';

export const MEMBER_ID_PREFIX = 'member:';

export const ScheduleMemberChip: React.FC<{ member: DailyScheduleTeamMember }> = ({ member }) => (
    <div className="w-[52px] flex flex-col items-center text-center">
        <div className="w-8 h-8 rounded-full overflow-hidden bg-primary/10 text-primary flex items-center justify-center text-[10px] font-black">
            {member.avatarUrl
                ? <OptimizedImage src={member.avatarUrl} alt={member.name} className="w-full h-full object-cover pointer-events-none" />
                : getInitials(member.name)}
        </div>
        <span className="mt-0.5 max-w-full truncate text-[10px] font-bold leading-tight text-slate-700 dark:text-slate-200">{member.name}</span>
        <UserJobCode userId={member.id} />
    </div>
);

const TeamMemberItem: React.FC<{
    member: DailyScheduleTeamMember;
    teamId: string;
    draggable: boolean;
    onSelect?: () => void;
}> = ({ member, teamId, draggable, onSelect }) => {
    // O membro se repete em cada líder da equipe: o id leva a coluna para ser único no quadro.
    const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
        id: `${MEMBER_ID_PREFIX}${teamId}:${member.id}`,
        data: { member, fromTeamId: teamId.split(':')[0] },
        disabled: !draggable,
    });
    return (
        <li title={member.name} className={isDragging ? 'opacity-40' : ''}>
            <div
                ref={setNodeRef}
                {...(draggable ? {
                    ...attributes,
                    ...listeners,
                    'data-drag-handle': true,
                    onClick: onSelect,
                    // Enter abre a escolha de equipe; espaço continua iniciando o arraste.
                    onKeyDown: (e: React.KeyboardEvent) => {
                        if (e.key === 'Enter' && !isDragging) {
                            e.preventDefault();
                            onSelect?.();
                            return;
                        }
                        listeners?.onKeyDown?.(e);
                    },
                } : {})}
                className={draggable ? 'cursor-grab select-none rounded-lg' : undefined}
            >
                <ScheduleMemberChip member={member} />
            </div>
        </li>
    );
};

interface ScheduleTeamColumnProps {
    team: DailyScheduleTeam;
    orders: DailyScheduleOrder[];
    readOnly: boolean;
    /** Durante um arraste: true = aceita, false = recusa, undefined = sem arraste. */
    accepts?: boolean;
    /** Permite arrastar os membros (não líderes) para outra equipe. */
    canMoveMembers?: boolean;
    /** Disponibilidade da equipe no dia (calendário de turnos). Ausente = não avaliável. */
    availability?: TeamAvailability;
    /** Liga/desliga um turno; ausente = somente leitura. */
    onToggleShift?: (teamId: string, shift: ShiftType, active: boolean) => void;
    /** Clique no membro (mesma permissão do arraste). */
    onSelectMember?: (member: DailyScheduleTeamMember, teamId: string) => void;
    onOpenActions: (order: DailyScheduleOrder, teamId: string) => void;
    onOpenOrder: (order: DailyScheduleOrder) => void;
}

export const ScheduleTeamColumn: React.FC<ScheduleTeamColumnProps> = ({
    team, orders, readOnly, accepts, canMoveMembers, availability, onToggleShift, onSelectMember, onOpenActions, onOpenOrder,
}) => {
    const { setNodeRef, isOver } = useDroppable({ id: `team:${team.id}`, data: { container: team.id } });

    const stateClass =
        accepts === false
            ? 'opacity-40'
            : isOver && accepts
                ? 'ring-2 ring-primary bg-primary/5'
                : accepts === undefined && availability?.status === 'unavailable'
                    ? 'opacity-60'
                    : '';

    return (
        <section
            ref={setNodeRef}
            className={`w-[300px] shrink-0 flex flex-col rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-900/40 transition-all ${stateClass}`}
            aria-label={`Líder ${team.leaderName} — equipe ${team.code}`}
        >
            <header className="flex items-center gap-2 p-3 border-b border-slate-200 dark:border-white/10">
                <div className="w-9 h-9 rounded-full overflow-hidden bg-primary/10 text-primary flex items-center justify-center text-xs font-black shrink-0">
                    {team.leaderAvatarUrl
                        ? <OptimizedImage src={team.leaderAvatarUrl} alt={team.leaderName} className="w-full h-full object-cover" />
                        : getInitials(team.leaderName)}
                </div>
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-black text-slate-900 dark:text-white truncate">{team.leaderName}</p>
                    <UserJobCode userId={team.leaderId} />
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider truncate" title={team.name}>{team.code}</p>
                </div>
                {availability && (
                    <ScheduleShiftToggles
                        availability={availability}
                        onToggle={onToggleShift && ((shift, active) => onToggleShift(team.teamId, shift, active))}
                    />
                )}
                <span className="text-xs font-black text-slate-500 bg-white dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-lg px-2 py-0.5">
                    {orders.length}
                </span>
                {accepts === false && <span className="material-symbols-outlined text-[16px] text-slate-400">block</span>}
            </header>

            <div className="flex-1 flex flex-col gap-2 p-2 min-h-[140px]">
                <SortableContext items={orders.map(o => o.id)} strategy={verticalListSortingStrategy}>
                    {orders.map((order, idx) => (
                        <SortableTeamOrderCard
                            key={order.id}
                            order={order}
                            teamId={team.id}
                            position={idx + 1}
                            disabled={readOnly}
                            onOpenActions={() => onOpenActions(order, team.id)}
                            onOpenOrder={() => onOpenOrder(order)}
                        />
                    ))}
                </SortableContext>
                {orders.length === 0 && (
                    <div className="flex-1 flex items-center justify-center rounded-xl border-2 border-dashed border-slate-200 dark:border-white/10 text-[11px] font-bold text-slate-400 py-6">
                        {readOnly ? 'Sem OSs programadas' : 'Solte uma OS aqui'}
                    </div>
                )}
            </div>

            {!!team.members?.length && (
                <ul aria-label="Membros da equipe" className="flex flex-wrap gap-x-1 gap-y-2 p-2 border-t border-slate-200 dark:border-white/10">
                    {team.members.map(member => (
                        <TeamMemberItem
                            key={member.id}
                            member={member}
                            teamId={team.id}
                            draggable={!!canMoveMembers && !member.isLeader}
                            onSelect={() => onSelectMember?.(member, team.teamId)}
                        />
                    ))}
                </ul>
            )}
        </section>
    );
};
