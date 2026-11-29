import React from 'react';
import type { ShiftType, TeamAvailability } from '../../../services/orders/dailyScheduleAvailability';

const BASE = 'rounded-md px-1.5 py-1 text-[10px] font-black leading-tight transition-colors enabled:hover:ring-1 enabled:hover:ring-current disabled:cursor-default';
/** TN azul (como no calendário de turnos), TE vermelho; desligado fica cinza. */
const ACTIVE: Record<ShiftType, string> = {
    TN: 'bg-blue-500/15 text-blue-700 dark:text-blue-400',
    TE: 'bg-red-500/15 text-red-700 dark:text-red-400',
};
const INACTIVE = 'bg-slate-500/10 text-slate-400 dark:text-slate-500';

interface ScheduleShiftTogglesProps {
    availability: TeamAvailability;
    /** Ausente = somente leitura. */
    onToggle?: (shift: ShiftType, active: boolean) => void;
}

/** TN e TE da equipe no dia: clicar liga, clicar de novo desliga. */
export const ScheduleShiftToggles: React.FC<ScheduleShiftTogglesProps> = ({ availability, onToggle }) => (
    <span className="flex gap-1" role="group" aria-label="Turnos do dia">
        {(['TN', 'TE'] as const).map(shift => {
            const active = availability.status === 'available' && availability.shifts.includes(shift);
            return (
                <button
                    key={shift}
                    type="button"
                    aria-pressed={active}
                    disabled={!onToggle}
                    onClick={() => onToggle?.(shift, !active)}
                    title={`${shift === 'TN' ? 'Turno normal' : 'Turno extra'}: ${active ? 'ativo' : 'inativo'}`}
                    className={`${BASE} ${active ? ACTIVE[shift] : INACTIVE}`}
                >
                    {shift}
                </button>
            );
        })}
    </span>
);
