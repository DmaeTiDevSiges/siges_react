import React from 'react';
import type { Order } from '../../types';
import { formatDateTime } from '../../utils/formatters';

/** Quem pediu, equipe, telefone e data do pedido: o mesmo bloco nos cartões de SS e de OS. */
export const RequesterInfo: React.FC<{ order: Order; className?: string }> = ({ order, className = 'mb-2' }) => {
    const raw = order as any; // algumas telas passam a linha do banco sem converter
    return (
        <div className={`grid grid-cols-2 gap-x-4 gap-y-0.5 text-caption font-semibold text-fg-muted ${className}`}>
            <span>{order.requesterName || raw.requester_name || 'Solicitante não identificado'}</span>
            <span className="text-right">{order.requesterTeamCode || raw.requester_team_code}</span>
            <span>{order.requesterPhone || order.phone}</span>
            <span className="text-right">{formatDateTime(order.requestedAt || raw.requested_at)}</span>
        </div>
    );
};
