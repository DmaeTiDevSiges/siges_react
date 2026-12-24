import React from 'react';
import type { OrderVisit } from '../../../types';
import { VisitReportPDFButton } from '../../reports/VisitReportPDFButton';
import { orderSituation, RecordCardHeader, SituationChip, TONES, type Situation } from '../../ui/RecordCardHeader';

const SUSPENDED = 6;

/** Processamento da visita (`ovProcessingId`). */
const VISIT_SITUATIONS: Record<number, Situation> = {
    1: { icon: 'edit_note', label: 'Rascunho', ...TONES.neutral },
    2: { icon: 'assignment_turned_in', label: 'Reportada', ...TONES.blue },
    3: { icon: 'verified', label: 'Revisada', ...TONES.amber },
    4: { icon: 'cancel', label: 'Rejeitada', ...TONES.red },
    5: { icon: 'check_circle', label: 'Aprovada', ...TONES.green },
};

/** Topo do cartão de visita no visual novo: PDF e as situações da OS e da visita. */
export const VisitCardHeader: React.FC<{ visit: OrderVisit }> = ({ visit }) => {
    const order = orderSituation(visit.ovOStatusId);
    const visitSituation = VISIT_SITUATIONS[Number(visit.ovProcessingId)];
    const reason = Number(visit.ovOStatusId) === SUSPENDED ? visit.ovOSuspendedReasonDescription : undefined;

    return (
        <RecordCardHeader
            mask={visit.ovMask}
            types={[visit.typeCode, visit.typeSubCode, visit.objectCode].filter(Boolean).join('/') || 'OS'}
            priorityCode={visit.priorityCode}
            priorityColor={visit.priorityColor}
            actions={(
                // O cartão inteiro abre a visita: o toque no PDF para aqui.
                <div onClick={e => e.stopPropagation()}>
                    <VisitReportPDFButton visitId={visit.id} visitMask={visit.ovMask || ''} variant="action" className="min-h-11" />
                </div>
            )}
        >
            {order && <SituationChip subject="OS" situation={order} description={visit.ovOStatusDescription} detail={reason} />}
            {visitSituation && <SituationChip subject="Visita" isOwnSubject situation={visitSituation} description={visit.processingDescription} />}
        </RecordCardHeader>
    );
};
