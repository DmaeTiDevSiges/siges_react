import React from 'react';
import type { Order } from '../../types';

interface OrderCardFooterProps {
    order: Order;
    progress: number;
    progressClassName: string;
    /** SituationChip com a data em que a situação começou: ocupa a linha toda. */
    situation: React.ReactNode;
    /** Há quantos dias a OS está aberta. */
    age: React.ReactNode;
    /** Menu de ações. */
    actions: React.ReactNode;
}

const known = (value?: string) => (value && value !== 'N/I' ? value : '');

/** Rodapé do cartão de OS: andamento (como divisória), contrato e equipe, situação com a data e, por último, idade e ações. */
export const OrderCardFooter: React.FC<OrderCardFooterProps> = ({ order, progress, progressClassName, situation, age, actions }) => {
    const raw = order as any; // algumas telas passam a linha do banco sem converter
    const join = (...parts: string[]) => parts.filter(Boolean).join(' · ');
    const contract = join(known(order.contractDescription || raw.contract_description), known(order.planDescription || raw.plan_description));
    const team = join(order.teamCode || raw.team_code, order.teamLeaderNameShort || raw.team_leader_name_short);
    const cause = order.causeReasonDescription || raw.cause_reason_description;
    const percent = Math.min(100, Math.max(0, Math.round(progress)));
    const cancel = Number(order.statusId) === 7
        ? join(order.canceledUserNameShort ?? '', order.cancelReasonDescription ?? '', order.cancelComments ? `"${order.cancelComments}"` : '')
        : '';

    return (
        <div className="mt-auto flex flex-col gap-3">
            {/* A barra de andamento faz o papel de divisória */}
            <div className="flex items-center gap-2">
                <div role="progressbar" aria-label="Andamento" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                    <div className={`h-full rounded-full transition-all duration-500 ${progressClassName}`} style={{ width: `${percent}%` }} />
                </div>
                <span className="text-caption font-semibold tabular-nums text-fg">{percent}%</span>
            </div>
            {/* Linhas fixas: os rodapés ficam alinhados entre os cartões */}
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-caption">
                {([['Contrato', contract], ['Equipe', team], ['Causa', cause]] as const).map(([label, value]) => (
                    <React.Fragment key={label}>
                        <dt className="text-fg-muted">{label}</dt>
                        <dd className="truncate text-right font-semibold text-fg" title={value || undefined}>{value || '—'}</dd>
                    </React.Fragment>
                ))}
            </dl>
            <ul aria-label="Situação">{situation}</ul>
            {cancel && <p className="text-caption text-danger-strong">{cancel}</p>}
            <div className="flex min-h-11 items-center justify-between gap-2">
                {age}
                <div onClick={(e) => e.stopPropagation()} className="relative z-10 ml-auto shrink-0">{actions}</div>
            </div>
        </div>
    );
};
