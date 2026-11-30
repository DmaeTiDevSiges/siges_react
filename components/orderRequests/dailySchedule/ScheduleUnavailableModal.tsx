import React from 'react';
import { Modal } from '../../ui/Modal';
import type { DailyScheduleTeam } from '../../../services/orders/dailyScheduleService';
import type { ShiftType } from '../../../services/orders/dailyScheduleAvailability';

interface ScheduleUnavailableModalProps {
    target: { orderMask: string; team: DailyScheduleTeam } | null;
    onCancel: () => void;
    /** Turno escolhido: confirma a programação e lança a disponibilidade. */
    onConfirm: (shift: ShiftType) => void;
}

const SHIFTS: Array<{ shift: ShiftType; title: string; className: string }> = [
    { shift: 'TN', title: 'Turno normal', className: 'bg-blue-600 hover:bg-blue-700' },
    { shift: 'TE', title: 'Turno extra', className: 'bg-purple-600 hover:bg-purple-700' },
];

/** Aviso ao programar uma OS para uma equipe sem turno no dia: escolher o turno confirma. */
export const ScheduleUnavailableModal: React.FC<ScheduleUnavailableModalProps> = ({ target, onCancel, onConfirm }) => (
    <Modal
        isOpen={!!target}
        onClose={onCancel}
        title="EQUIPE INDISPONÍVEL"
        maxWidth="sm"
        type="warning"
    >
        {target && (
            <div className="flex flex-col gap-4 py-2">
                <p className="text-sm text-slate-600 dark:text-slate-300">
                    A equipe <strong className="text-slate-900 dark:text-white">{target.team.code}</strong> (líder{' '}
                    <strong>{target.team.leaderName}</strong>) está sem turno lançado neste dia. Programar a OS{' '}
                    <strong className="text-slate-900 dark:text-white">{target.orderMask}</strong> para ela?
                </p>
                <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                    Escolha o turno: ele é lançado no calendário e a OS é programada.
                </p>
                <div className="grid grid-cols-2 gap-3">
                    {SHIFTS.map(({ shift, title, className }) => (
                        <button
                            key={shift}
                            type="button"
                            title={title}
                            onClick={() => onConfirm(shift)}
                            className={`py-4 rounded-2xl text-lg font-black tracking-widest text-white shadow-lg active:scale-95 transition-all ${className}`}
                        >
                            {shift}
                        </button>
                    ))}
                </div>
            </div>
        )}
    </Modal>
);
