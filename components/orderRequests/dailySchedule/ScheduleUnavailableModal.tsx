import React from 'react';
import { Modal } from '../../ui/Modal';
import { ShiftChoiceButtons } from './ShiftChoiceButtons';
import type { DailyScheduleTeam } from '../../../services/orders/dailyScheduleService';
import type { ShiftType } from '../../../services/orders/dailyScheduleAvailability';

interface ScheduleUnavailableModalProps {
    target: { orderMask: string; team: DailyScheduleTeam } | null;
    onCancel: () => void;
    /** Turno escolhido: confirma a programação e lança a disponibilidade. */
    onConfirm: (shift: ShiftType) => void;
}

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
                    Escolha o turno: ele é lançado no calendário e só então a OS é programada.
                </p>
                <ShiftChoiceButtons onChoose={onConfirm} />
            </div>
        )}
    </Modal>
);
