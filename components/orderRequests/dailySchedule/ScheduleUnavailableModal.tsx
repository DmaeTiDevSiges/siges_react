import React from 'react';
import { Modal } from '../../ui/Modal';
import type { DailyScheduleTeam } from '../../../services/orders/dailyScheduleService';

interface ScheduleUnavailableModalProps {
    target: { orderMask: string; team: DailyScheduleTeam } | null;
    onCancel: () => void;
    onConfirm: () => void;
}

/** Aviso ao programar uma OS para uma equipe sem turno no dia: informa, não bloqueia. */
export const ScheduleUnavailableModal: React.FC<ScheduleUnavailableModalProps> = ({ target, onCancel, onConfirm }) => (
    <Modal
        isOpen={!!target}
        onClose={onCancel}
        onConfirm={onConfirm}
        title="EQUIPE INDISPONÍVEL"
        maxWidth="sm"
        type="warning"
        confirmLabel="Programar mesmo assim"
    >
        {target && (
            <div className="flex flex-col gap-4 py-2">
                <p className="text-sm text-slate-600 dark:text-slate-300">
                    A equipe <strong className="text-slate-900 dark:text-white">{target.team.code}</strong> (líder{' '}
                    <strong>{target.team.leaderName}</strong>) está sem turno lançado neste dia. Programar a OS{' '}
                    <strong className="text-slate-900 dark:text-white">{target.orderMask}</strong> para ela?
                </p>
                <button
                    type="button"
                    onClick={onCancel}
                    className="w-full py-3 rounded-2xl font-black uppercase tracking-widest text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 transition-colors"
                >
                    Cancelar
                </button>
            </div>
        )}
    </Modal>
);
