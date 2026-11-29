import React from 'react';
import type { TeamAvailability } from '../../../services/orders/dailyScheduleAvailability';

const BADGE = 'rounded-md px-1.5 py-0.5 text-[10px] font-black leading-tight';
/** Mesmas cores do calendário de turnos: TN azul, TE roxo. */
const SHIFT_COLORS = {
    TN: 'bg-blue-500/15 text-blue-700 dark:text-blue-400',
    TE: 'bg-purple-500/15 text-purple-700 dark:text-purple-400',
};

/** Selo de disponibilidade da equipe no dia. Sem informação, não renderiza nada. */
export const ScheduleAvailabilityBadge: React.FC<{ availability?: TeamAvailability }> = ({ availability }) => {
    if (!availability || availability.status === 'unknown') return null;
    if (availability.status === 'unavailable') {
        return <span className={`${BADGE} bg-rose-500/15 text-rose-700 dark:text-rose-400`}>Indisponível</span>;
    }
    return (
        <span className="flex gap-1">
            {availability.shifts.map(shift => <span key={shift} className={`${BADGE} ${SHIFT_COLORS[shift]}`}>{shift}</span>)}
        </span>
    );
};
