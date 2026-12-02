import React from 'react';
import type { ArrivalShow } from '../../hooks/useNotificationArrival';
import { getInitials } from '../../utils/formatters';

interface Props {
    arrival: ArrivalShow | null;
    onClick?: () => void;
}

/**
 * Chip de chegada de notificação: desliza da margem direita abaixo do header,
 * fica 1,5 s e recolhe (animação `animate-notif-chip`, 2 s no total).
 * Alimentado por useNotificationArrival; qualquer notificação aparece aqui.
 */
export const NotificationArrivalToast: React.FC<Props> = ({ arrival, onClick }) => {
    if (!arrival) return null;
    const heading = arrival.senderName || arrival.title;
    const text = arrival.message;

    return (
        <div role="status" aria-live="polite" className="pointer-events-none">
            <button
                key={arrival.key}
                type="button"
                onClick={onClick}
                className="animate-notif-chip pointer-events-auto flex items-center gap-2.5 max-w-[min(18rem,92vw)] pl-2 pr-4 py-2 rounded-l-full bg-surface-light dark:bg-card-dark shadow-lg ring-1 ring-slate-200 dark:ring-slate-700 text-left"
            >
                {arrival.avatarUrl ? (
                    <img src={arrival.avatarUrl} alt="" className="w-9 h-9 rounded-full object-cover shrink-0" />
                ) : arrival.senderName ? (
                    <span aria-hidden="true" className="w-9 h-9 rounded-full bg-primary/15 text-primary text-xs font-bold flex items-center justify-center shrink-0">
                        {getInitials(arrival.senderName)}
                    </span>
                ) : (
                    <img src="/siges_logo.png" alt="" className="w-9 h-9 object-contain shrink-0" />
                )}
                <span className="min-w-0 flex flex-col">
                    <span className="truncate text-sm font-bold text-slate-900 dark:text-white">{heading}</span>
                    {text && <span className="truncate text-xs text-slate-600 dark:text-slate-300">{text}</span>}
                </span>
            </button>
        </div>
    );
};
