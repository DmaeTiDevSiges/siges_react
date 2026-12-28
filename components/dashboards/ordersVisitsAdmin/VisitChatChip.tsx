import React from 'react';
import type { OrderVisit, VisitChatSummary } from '../../../types';
import { SituationChip, TONES } from '../../ui/RecordCardHeader';

export const chatMessagesLabel = ({ messages }: VisitChatSummary) => `${messages} ${messages === 1 ? 'mensagem' : 'mensagens'}`;

/** Chat da visita no cartão: azul em aberto, neutro depois de encerrado. */
export const VisitChatChip: React.FC<{ chat: VisitChatSummary; status?: OrderVisit['chatStatus'] }> = ({ chat, status }) => (
    <SituationChip
        subject="Chat"
        situation={{ icon: 'forum', label: chatMessagesLabel(chat), ...(status === 'closed' ? TONES.neutral : TONES.blue) }}
        detail={status === 'closed' ? 'encerrado' : undefined}
    />
);
