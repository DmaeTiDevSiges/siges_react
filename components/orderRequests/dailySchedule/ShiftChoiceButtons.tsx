import React from 'react';
import type { ShiftType } from '../../../services/orders/dailyScheduleAvailability';

const SHIFTS: Array<{ shift: ShiftType; title: string; className: string }> = [
    { shift: 'TN', title: 'Turno normal', className: 'bg-blue-600 hover:bg-blue-700' },
    { shift: 'TE', title: 'Turno extra', className: 'bg-purple-600 hover:bg-purple-700' },
];

/** Escolha do turno que confirma a programação numa equipe sem turno no dia. */
export const ShiftChoiceButtons: React.FC<{ disabled?: boolean; onChoose: (shift: ShiftType) => void }> = ({ disabled, onChoose }) => (
    <div className="grid grid-cols-2 gap-3">
        {SHIFTS.map(({ shift, title, className }) => (
            <button
                key={shift}
                type="button"
                title={title}
                disabled={disabled}
                onClick={() => onChoose(shift)}
                className={`py-4 rounded-2xl text-lg font-black tracking-widest text-white shadow-lg active:scale-95 transition-all disabled:opacity-50 ${className}`}
            >
                {shift}
            </button>
        ))}
    </div>
);
