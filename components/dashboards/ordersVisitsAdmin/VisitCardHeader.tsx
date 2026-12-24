import React from 'react';
import type { OrderVisit } from '../../../types';
import { getPriorityColor, getStatusConfig } from '../../../utils/formatters';
import { VisitReportPDFButton } from '../../reports/VisitReportPDFButton';

interface Situation { icon: string; label: string; chip: string; iconColor: string }

const NEUTRAL = { chip: 'bg-surface-2', iconColor: 'text-fg-muted' };
const GREEN = { chip: 'bg-emerald-500/15', iconColor: 'text-emerald-600 dark:text-emerald-400' };
const AMBER = { chip: 'bg-amber-500/15', iconColor: 'text-amber-600 dark:text-amber-400' };
const RED = { chip: 'bg-red-500/15', iconColor: 'text-red-600 dark:text-red-400' };
const BLUE = { chip: 'bg-blue-500/15', iconColor: 'text-blue-600 dark:text-blue-400' };

/** Situação da OS (ids 4 a 8). As demais usam o ícone geral do status, em tom neutro. */
const ORDER_SITUATIONS: Record<number, Situation> = {
    4: { icon: 'calendar_today', label: 'Agendada', ...BLUE },
    5: { icon: 'play_arrow', label: 'Execução', ...GREEN },
    6: { icon: 'pause', label: 'Suspensa', ...AMBER },
    7: { icon: 'cancel', label: 'Cancelada', ...RED },
    8: { icon: 'stop_circle', label: 'Concluída', ...NEUTRAL },
};
const SUSPENDED = 6;

/** Processamento da visita (`ovProcessingId`). */
const VISIT_SITUATIONS: Record<number, Situation> = {
    1: { icon: 'edit_note', label: 'Rascunho', ...NEUTRAL },
    2: { icon: 'assignment_turned_in', label: 'Reportada', ...BLUE },
    3: { icon: 'verified', label: 'Revisada', ...AMBER },
    4: { icon: 'cancel', label: 'Rejeitada', ...RED },
    5: { icon: 'check_circle', label: 'Aprovada', ...GREEN },
};

/** O banco manda parte das descrições em maiúsculas: "EXECUÇÃO" → "Execução". */
const sentenceCase = (text: string) => {
    const lower = text.trim().toLocaleLowerCase('pt-BR');
    return lower.charAt(0).toLocaleUpperCase('pt-BR') + lower.slice(1);
};

const SituationChip: React.FC<{ subject: 'OS' | 'Visita'; situation: Situation; description?: string; /** Complemento ao lado da situação (ex.: motivo da suspensão). */ detail?: string }> = ({ subject, situation, description, detail }) => (
    <li className={`flex min-w-0 max-w-full items-center gap-1 rounded-2xl py-1 pl-1.5 pr-2.5 text-caption text-fg ${situation.chip}`}>
        <span aria-hidden="true" className={`material-symbols-outlined shrink-0 text-[16px] ${situation.iconColor}`}>{situation.icon}</span>
        <span className="min-w-0 break-words">
            {/* O cartão já é da visita: só o leitor de tela precisa do nome. */}
            <span className={subject === 'Visita' ? 'sr-only' : 'text-fg-muted'}>{subject}:</span> <span className="font-semibold">{sentenceCase(description || situation.label)}</span>
            {detail && <> · {sentenceCase(detail)}</>}
        </span>
    </li>
);

/** Topo do cartão de visita no visual novo: número e prioridade, PDF, e as situações da OS e da visita por extenso. */
export const VisitCardHeader: React.FC<{ visit: OrderVisit }> = ({ visit }) => {
    const types = [visit.typeCode, visit.typeSubCode, visit.objectCode].filter(Boolean).join('/') || 'OS';
    const orderStatusId = visit.ovOStatusId ? Number(visit.ovOStatusId) : null;
    const orderConfig = getStatusConfig(orderStatusId ?? undefined);
    const orderSituation = orderStatusId === null ? null
        : ORDER_SITUATIONS[orderStatusId] ?? { icon: orderConfig.icon, label: orderConfig.label, ...NEUTRAL };
    const visitSituation = VISIT_SITUATIONS[Number(visit.ovProcessingId)];
    const reason = orderStatusId === SUSPENDED ? visit.ovOSuspendedReasonDescription : undefined;

    return (
        <div className="flex flex-col gap-3">
            <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 gap-3">
                    <span aria-hidden="true" className="w-1.5 shrink-0 rounded-full" style={{ backgroundColor: getPriorityColor(visit.priorityColor || visit.priorityCode || 'AT') }} />
                    <div className="min-w-0">
                        <p className="break-words text-title max-[429px]:text-headline font-semibold tabular-nums leading-tight text-fg">{visit.ovMask}</p>
                        <p className="text-caption text-fg-muted">
                            <span>{types}</span>{visit.priorityCode && <> · <span>Prioridade {visit.priorityCode}</span></>}
                        </p>
                    </div>
                </div>
                {/* O cartão inteiro abre a visita: o toque no PDF para aqui. */}
                <div onClick={e => e.stopPropagation()}>
                    <VisitReportPDFButton visitId={visit.id} visitMask={visit.ovMask || ''} variant="action" className="min-h-11" />
                </div>
            </div>

            {(orderSituation || visitSituation) && (
                <ul aria-label="Situação" className="flex flex-wrap gap-1.5">
                    {orderSituation && <SituationChip subject="OS" situation={orderSituation} description={visit.ovOStatusDescription} detail={reason} />}
                    {visitSituation && <SituationChip subject="Visita" situation={visitSituation} description={visit.processingDescription} />}
                </ul>
            )}
        </div>
    );
};
