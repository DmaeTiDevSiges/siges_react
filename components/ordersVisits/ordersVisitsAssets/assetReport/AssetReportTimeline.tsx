/**
 * Faixa de etapas do relatório do ativo (fluxo novo) + histórico recolhível.
 * Rascunho · Reportado · Revisado · Aprovado · Arquivado; Rejeitado é um desvio
 * em vermelho na posição de Revisado. A query dos logs fica na tela.
 */
import React, { useState } from 'react';
import { OvaProcessingLog } from '../../../../types';
import { formatDateInBrazil } from '../../../../utils/formatters';
import { OVA_PROCESSING, REPORT_FIELD_LABELS } from './assetReportShared';

interface AssetReportTimelineProps {
    processingId: number;
    isFiled: boolean;
    logs: OvaProcessingLog[];
}

const ACTION_VERBS: Record<OvaProcessingLog['action'], string> = {
    report: 'Reportou',
    revert_draft: 'Voltou para rascunho',
    review: 'Revisou',
    reject: 'Rejeitou',
    approve: 'Aprovou',
    reopen: 'Estornou a aprovação',
    file: 'Arquivou',
    review_cancelled: 'Cancelou a revisão',
};

export const AssetReportTimeline: React.FC<AssetReportTimelineProps> = ({ processingId, isFiled, logs }) => {
    const [open, setOpen] = useState(false);
    const rejected = processingId === OVA_PROCESSING.REJECTED;

    const steps = [
        { key: 'draft', label: 'Rascunho', active: processingId === OVA_PROCESSING.DRAFT && !isFiled },
        { key: 'reported', label: 'Reportado', active: processingId === OVA_PROCESSING.REPORTED && !isFiled },
        rejected
            ? { key: 'rejected', label: 'Rejeitado', active: !isFiled, danger: true }
            : { key: 'reviewed', label: 'Revisado', active: processingId === OVA_PROCESSING.REVIEWED && !isFiled },
        { key: 'approved', label: 'Aprovado', active: processingId === OVA_PROCESSING.APPROVED && !isFiled },
        { key: 'filed', label: 'Arquivado', active: isFiled },
    ];

    return (
        <section aria-label="Etapas do relatório" className="bg-white dark:bg-slate-900 rounded-2xl p-4 shadow-sm border border-slate-100 dark:border-slate-800">
            <ol className="flex items-center gap-1 overflow-x-auto">
                {steps.map(step => {
                    const color = step.active
                        ? ('danger' in step && step.danger ? 'bg-red-600 text-white' : 'bg-indigo-600 text-white')
                        : ('danger' in step && step.danger ? 'bg-red-50 text-red-600 dark:bg-red-900/20' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400');
                    return (
                        <li
                            key={step.key}
                            aria-current={step.active ? 'step' : undefined}
                            className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-black uppercase tracking-wider ${color}`}
                        >
                            {step.label}
                        </li>
                    );
                })}
            </ol>

            {logs.length > 0 && (
                <div className="mt-3">
                    <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => setOpen(v => !v)}
                        className="min-h-[40px] flex items-center gap-1 text-xs font-black text-slate-600 dark:text-slate-300"
                    >
                        <span className="material-symbols-outlined text-base" aria-hidden="true">{open ? 'expand_less' : 'expand_more'}</span>
                        Histórico ({logs.length})
                    </button>
                    {open && (
                        <ul aria-label="Histórico" className="mt-1 space-y-2">
                            {logs.map(l => {
                                const detail = [l.reasonDescription, l.notes].filter(Boolean).join(' — ');
                                // Rótulo repetido (ex.: latitude e longitude = "Localização") aparece uma vez.
                                const changed = [...new Set((l.changedFields || []).map(f => REPORT_FIELD_LABELS[f] || f))];
                                return (
                                    <li key={l.id} className="text-xs text-slate-700 dark:text-slate-300">
                                        <p>
                                            <span className="font-black">{ACTION_VERBS[l.action] || l.action}</span>
                                            {l.userName ? ` · ${l.userName}` : ''}
                                            {' · '}
                                            <span className="text-slate-500 dark:text-slate-400">{formatDateInBrazil(l.createdAt, 'dateTime')}</span>
                                        </p>
                                        {detail && <p className="mt-0.5">{detail}</p>}
                                        {changed.length > 0 && <p className="mt-0.5 text-slate-500 dark:text-slate-400">Alterou: {changed.join(', ')}</p>}
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>
            )}
        </section>
    );
};
