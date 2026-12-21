import React from 'react';
import type { OrderVisit } from '../../types';
import { formatCurrency } from '../../utils/formatters';

export interface VisitCostsStage {
    processingId?: number;
    costsStatus?: OrderVisit['ovCostsStatus'];
}

interface Props extends VisitCostsStage {
    servicesValue?: number;
    materialsValue?: number;
    vehiclesValue?: number;
    totalValue?: number;
    /** Motivo da rejeição (ou do estorno): mostrado ao passar o mouse no total rejeitado. */
    rejectionReason?: string | null;
    /** Ação mostrada logo à esquerda do total (ex.: estornar a aprovação). */
    totalAction?: React.ReactNode;
}

const COSTS_SUFFIX: Record<string, string> = { pending: 'A ENVIAR', waiting: 'EM ANALISE', approved: 'APROVADO', rejected: 'REJEITADO' };
// Mesmos ícones dos cards de custos do painel de visitas; no rejeitado, o ⓘ indica o motivo no hover.
const COSTS_ICON: Record<string, string> = { pending: 'receipt_long', waiting: 'hourglass_top', approved: 'check_circle', rejected: 'info' };

/** Rodapé de custos dos cards da visita e dos ativos da visita. */
export const VisitCostsFooter: React.FC<Props> = ({ servicesValue, materialsValue, vehiclesValue, totalValue, processingId, costsStatus, rejectionReason, totalAction }) => {
    // Situação financeira ao lado do TOTAL (só na etapa financeira, processamento 5)
    const costsSuffix = processingId === 5 ? COSTS_SUFFIX[costsStatus || 'pending'] : undefined;
    const costsIcon = processingId === 5 ? COSTS_ICON[costsStatus || 'pending'] : undefined;
    const reasonTitle = processingId === 5 && costsStatus === 'rejected' && rejectionReason?.trim()
        ? `Motivo: ${rejectionReason.trim()}`
        : undefined;
    // Total rejeitado em destaque vermelho; demais situações em verde.
    const isRejected = processingId === 5 && costsStatus === 'rejected';
    const totalTone = isRejected
        ? { box: 'bg-red-500/10 border-red-500/30', label: 'text-red-600 dark:text-red-400', value: 'text-red-600 dark:text-red-400' }
        : { box: 'bg-emerald-500/10 border-emerald-500/20', label: 'text-emerald-600 dark:text-emerald-500/70', value: 'text-emerald-600 dark:text-emerald-500' };
    return (
        <div data-testid="visit-costs-footer" className="flex flex-wrap items-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800/30">
            <div className="flex flex-col gap-0.5 px-2.5 py-1.5 bg-blue-500/5 border border-blue-500/10 rounded-xl min-w-[70px]">
                <span className="text-[8px] font-black text-blue-500 dark:text-blue-400/70 uppercase leading-none">Serviços</span>
                <span className="text-[11px] font-bold text-blue-600 dark:text-blue-400 leading-none">{formatCurrency(servicesValue || 0)}</span>
            </div>
            <div className="flex flex-col gap-0.5 px-2.5 py-1.5 bg-amber-500/5 border border-amber-500/10 rounded-xl min-w-[70px]">
                <span className="text-[8px] font-black text-amber-500 dark:text-amber-400/70 uppercase leading-none">Materiais</span>
                <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 leading-none">{formatCurrency(materialsValue || 0)}</span>
            </div>
            <div className="flex flex-col gap-0.5 px-2.5 py-1.5 bg-purple-500/5 border border-purple-500/10 rounded-xl min-w-[70px]">
                <span className="text-[8px] font-black text-purple-500 dark:text-purple-400/70 uppercase leading-none">Transp.</span>
                <span className="text-[11px] font-bold text-purple-600 dark:text-purple-400 leading-none">{formatCurrency(vehiclesValue || 0)}</span>
            </div>
            {totalAction && <div className="ml-auto flex items-center">{totalAction}</div>}
            <div
                data-testid="visit-costs-total"
                className={`flex flex-col items-end gap-0.5 px-3 py-1.5 border rounded-xl ${totalTone.box}${totalAction ? '' : ' ml-auto'}${reasonTitle ? ' cursor-help' : ''}`}
                title={reasonTitle}
            >
                <span className={`text-[8px] font-black uppercase leading-none ${totalTone.label}`}>
                    TOTAL{costsSuffix ? ` ${costsSuffix}` : ''}
                </span>
                <span className={`flex items-center gap-1 ${totalTone.value}`}>
                    {costsIcon && (
                        <span data-testid="visit-costs-total-icon" className="material-symbols-outlined text-[14px] leading-none" aria-hidden="true">{costsIcon}</span>
                    )}
                    <span data-testid="visit-costs-total-value" className="text-[13px] font-black leading-none tracking-tight">
                        {formatCurrency(totalValue || 0)}
                    </span>
                </span>
            </div>
        </div>
    );
};
