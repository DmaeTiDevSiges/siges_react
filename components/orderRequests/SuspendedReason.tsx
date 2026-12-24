import React from 'react';
import type { Order } from '../../types';
import { sentenceCase } from '../ui/RecordCardHeader';

const SUSPENDED = 6;

/** Motivo ao lado da situação, só na OS ou SS suspensa: "SUSPENSA · Aguardando material". */
export const SuspendedReason: React.FC<{ order: Order }> = ({ order }) => (
    Number(order.statusId) === SUSPENDED && order.suspendedReasonDescription?.trim()
        ? <span className="normal-case tracking-normal break-words"> · {sentenceCase(order.suspendedReasonDescription)}</span>
        : null
);
