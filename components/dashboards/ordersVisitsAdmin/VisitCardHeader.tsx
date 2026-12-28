import React from 'react';
import type { OrderVisit, VisitChatSummary, VisitEvaluationSummary } from '../../../types';
import { VisitReportPDFButton } from '../../reports/VisitReportPDFButton';
import { financialStatusTitle } from '../../ordersVisits/OrderVisitFinancialStatus';
import { isFinancialApprovalEnabled, type VisitCostsStatus } from '../../../features';
import { VisitEvaluationChip } from './VisitEvaluationChip';
import { VisitChatChip } from './VisitChatChip';
import { orderSituation, RecordCardHeader, SituationChip, TONES, type Situation } from '../../ui/RecordCardHeader';

const SUSPENDED = 6;
const CONCLUDED = 8;
const APPROVED = 5;

/** Processamento da visita (`ovProcessingId`). */
export const VISIT_SITUATIONS: Record<number, Situation> = {
    1: { icon: 'edit_note', label: 'Rascunho', ...TONES.neutral },
    2: { icon: 'assignment_turned_in', label: 'Reportada', ...TONES.blue },
    3: { icon: 'verified', label: 'Revisada', ...TONES.amber },
    4: { icon: 'cancel', label: 'Rejeitada', ...TONES.red },
    5: { icon: 'check_circle', label: 'Aprovada', ...TONES.green },
};

/** Situação dos custos da visita aprovada (mesmos termos do total do cartão). */
const COSTS_SITUATIONS: Record<VisitCostsStatus, Situation> = {
    pending: { icon: 'hourglass_empty', label: 'A enviar', ...TONES.neutral },
    waiting: { icon: 'send_money', label: 'Em análise', ...TONES.blue },
    approved: { icon: 'paid', label: 'Aprovados', ...TONES.green },
    rejected: { icon: 'money_off', label: 'Rejeitados', ...TONES.red },
};

interface VisitCardHeaderProps {
    visit: OrderVisit;
    /** Avaliação da visita; sem ela, nada aparece. */
    evaluation?: VisitEvaluationSummary;
    /** Mensagens do chat; sem elas, nada aparece. */
    chat?: VisitChatSummary;
    /** Torna o número um botão que abre a OS (detalhe da visita). */
    onViewOrder?: () => void;
    /** Detalhe da visita: mostra também a situação financeira e, com a OS não concluída, o progresso. */
    isDetail?: boolean;
}

/** Topo do cartão de visita no visual novo (lista e detalhe): PDF e as situações da OS e da visita. */
export const VisitCardHeader: React.FC<VisitCardHeaderProps> = ({ visit, evaluation, chat, onViewOrder, isDetail = false }) => {
    const order = orderSituation(visit.ovOStatusId);
    const visitSituation = VISIT_SITUATIONS[Number(visit.ovProcessingId)];
    const reason = Number(visit.ovOStatusId) === SUSPENDED ? visit.ovOSuspendedReasonDescription : undefined;
    // Na lista, a situação financeira já aparece no total.
    const costsStatus = isDetail && isFinancialApprovalEnabled() && Number(visit.ovProcessingId) === APPROVED ? visit.ovCostsStatus : undefined;
    const progress = Math.round(Math.min(100, Math.max(0, Number(visit.progress) || 0)));

    return (
        <RecordCardHeader
            mask={visit.ovMask || 'Sem número'}
            onMaskClick={onViewOrder}
            maskClassName="text-2xl max-[429px]:text-xl font-bold leading-tight text-fg"
            types={[visit.typeCode, visit.typeSubCode, visit.objectCode].filter(Boolean).join('/') || 'OS'}
            priorityCode={visit.priorityCode}
            priorityColor={visit.priorityColor}
            actions={(
                // O cartão inteiro abre a visita: o toque no PDF para aqui.
                <div onClick={e => e.stopPropagation()}>
                    <VisitReportPDFButton visitId={visit.id} visitMask={visit.ovMask || ''} compact={!isDetail} className="min-h-11 min-w-11" />
                </div>
            )}
        >
            {order && <SituationChip subject="OS" situation={order} description={visit.ovOStatusDescription} detail={reason} />}
            {visitSituation && <SituationChip subject="Visita" isOwnSubject situation={visitSituation} description={visit.processingDescription} />}
            {evaluation && <VisitEvaluationChip evaluation={evaluation} />}
            {chat && <VisitChatChip chat={chat} status={visit.chatStatus} />}
            {costsStatus && (
                <SituationChip
                    subject="Custos"
                    situation={COSTS_SITUATIONS[costsStatus]}
                    title={financialStatusTitle({
                        costsStatus, waitingAt: visit.ovCostsWaitingAt, approvedAt: visit.ovCostsApprovedAt,
                        rejectedAt: visit.ovCostsRejectedAt, rejectionReason: visit.ovCostsRejectionReason,
                    })}
                />
            )}
            {isDetail && Number(visit.ovOStatusId) !== CONCLUDED && (
                <li className="flex min-h-8 items-center rounded-2xl bg-surface-2 px-2.5 py-1 text-caption text-fg">
                    <span role="progressbar" aria-label="Progresso da visita" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} className="flex items-center gap-1.5">
                        <span className="text-fg-muted">Progresso:</span>
                        <span aria-hidden="true" className="h-1.5 w-10 overflow-hidden rounded-full bg-fg/15"><span className="block h-full rounded-full bg-brand" style={{ width: `${progress}%` }} /></span>
                        <span className="font-semibold tabular-nums">{progress}%</span>
                    </span>
                </li>
            )}
        </RecordCardHeader>
    );
};
