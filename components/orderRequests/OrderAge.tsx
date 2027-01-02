import React from 'react';
import { formatDateTime } from '../../utils/formatters';
import { ageLabel, ageLevel, daysSince, type AgeLevel } from '../../utils/orderAttention';

const LEVELS: Record<AgeLevel, string> = {
    normal: 'bg-surface-2 text-fg-muted',
    warning: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
    late: 'bg-red-500/15 text-red-700 dark:text-red-300',
};

/** Há quantos dias a SS ou OS foi aberta: âmbar acima de 15 dias, vermelho acima de 30. `hidePrefix` (cartões): a palavra fica só para o leitor de tela. */
export const OrderAge: React.FC<{ date?: string | null; prefix: string; hidePrefix?: boolean }> = ({ date, prefix, hidePrefix }) => {
    const days = daysSince(date);
    if (days === null) return null;
    return (
        <span title={formatDateTime(date)} className={`inline-flex items-center gap-1 rounded-2xl py-1 pl-1.5 pr-2.5 text-caption font-semibold ${LEVELS[ageLevel(days)]}`}>
            <span aria-hidden="true" className="material-symbols-outlined text-[16px]">schedule</span>
            <span className={hidePrefix ? 'sr-only' : ''}>{prefix}</span> <span className={hidePrefix ? 'first-letter:uppercase inline-block' : ''}>{ageLabel(days)}</span>
        </span>
    );
};
