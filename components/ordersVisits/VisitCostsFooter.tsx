import React from 'react';
import type { OrderVisit } from '../../types';
import { formatCurrency } from '../../utils/formatters';
import type { VisitCostsDetailsKind } from './VisitCostsDetails';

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
    /** Substitui o ícone da situação financeira no total (ex.: botão de estornar a aprovação). */
    totalIcon?: React.ReactNode;
    /** Com esta função, as caixas de valores (com valor) abrem/recolhem o detalhe. */
    onToggleDetails?: (kind: VisitCostsDetailsKind) => void;
    /** Detalhe aberto no momento (para a setinha e o aria-expanded). */
    openDetails?: VisitCostsDetailsKind | null;
}

/** Caixa de valor; vira botão quando abre um detalhe. */
const ValueBox: React.FC<{
    label: string;
    value?: number;
    tone: { box: string; label: string; value: string };
    kind?: VisitCostsDetailsKind;
    onToggle?: (kind: VisitCostsDetailsKind) => void;
    isOpen?: boolean;
}> = ({ label, value, tone, kind, onToggle, isOpen = false }) => {
    // Com detalhe disponível, toda caixa mostra a setinha; sem valor (R$ 0,00 não tem
    // lançamento) fica desabilitada e o clique não faz nada — nem abre a visita.
    const hasToggle = !!kind && !!onToggle;
    const hasData = (Number(value) || 0) > 0;
    const body = (
        <>
            <span className={`flex items-center gap-0.5 text-[8px] font-black uppercase leading-none ${tone.label}`}>
                {label}
                {hasToggle && (
                    <span className={`material-symbols-outlined text-[12px] leading-none transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true">expand_more</span>
                )}
            </span>
            <span className={`self-end @min-[540px]:self-auto text-[11px] font-bold leading-none ${tone.value}`}>{formatCurrency(value || 0)}</span>
        </>
    );
    // Larguras iguais; a caixa nunca fica menor que o valor: sem espaço, desce para a linha de baixo.
    // Valor sempre à direita: abaixo do nome no cartão estreito, na mesma linha no largo.
    const boxClass = `flex flex-[1_1_84px] min-w-max flex-col justify-between gap-x-2 gap-y-0.5 @min-[540px]:flex-row @min-[540px]:items-center px-2.5 py-1.5 border rounded-xl ${tone.box}`;
    if (hasToggle && kind && onToggle) {
        return (
            <button
                type="button"
                aria-expanded={hasData ? isOpen : undefined}
                aria-disabled={hasData ? undefined : true}
                title={hasData ? undefined : 'Sem lançamentos'}
                onClick={(e) => {
                    e.stopPropagation();
                    if (hasData) onToggle(kind);
                }}
                className={`${boxClass} text-left transition-colors ${hasData
                    ? `cursor-pointer hover:brightness-95 ${isOpen ? 'ring-1 ring-current' : ''}`
                    : 'cursor-not-allowed opacity-50'}`}
            >
                {body}
            </button>
        );
    }
    return <div className={boxClass}>{body}</div>;
};

const SERVICES_TONE = { box: 'bg-blue-500/5 border-blue-500/10', label: 'text-blue-500 dark:text-blue-400/70', value: 'text-blue-600 dark:text-blue-400' };
const MATERIALS_TONE = { box: 'bg-amber-500/5 border-amber-500/10', label: 'text-amber-500 dark:text-amber-400/70', value: 'text-amber-600 dark:text-amber-400' };
const VEHICLES_TONE = { box: 'bg-purple-500/5 border-purple-500/10', label: 'text-purple-500 dark:text-purple-400/70', value: 'text-purple-600 dark:text-purple-400' };

const COSTS_SUFFIX: Record<string, string> = { pending: 'A ENVIAR', waiting: 'EM ANALISE', approved: 'APROVADO', rejected: 'REJEITADO' };
// Mesmos ícones dos cards de custos do painel de visitas; no rejeitado, o ⓘ indica o motivo no hover.
const COSTS_ICON: Record<string, string> = { pending: 'receipt_long', waiting: 'hourglass_top', approved: 'check_circle', rejected: 'info' };

/** Rodapé de custos dos cards da visita e dos ativos da visita. */
export const VisitCostsFooter: React.FC<Props> = ({ servicesValue, materialsValue, vehiclesValue, totalValue, processingId, costsStatus, rejectionReason, totalIcon, onToggleDetails, openDetails = null }) => {
    // Situação financeira ao lado do TOTAL (só na etapa financeira, processamento 5)
    const costsSuffix = processingId === 5 ? COSTS_SUFFIX[costsStatus || 'pending'] : undefined;
    const costsIcon = processingId === 5 ? COSTS_ICON[costsStatus || 'pending'] : undefined;
    const rejectionText = processingId === 5 && costsStatus === 'rejected' ? rejectionReason?.trim() || '' : '';
    const reasonTitle = rejectionText ? `Motivo: ${rejectionText}` : undefined;
    // Total rejeitado em destaque vermelho; demais situações em verde.
    const isRejected = processingId === 5 && costsStatus === 'rejected';
    const totalTone = isRejected
        ? { box: 'bg-red-500/10 border-red-500/30', label: 'text-red-600 dark:text-red-400', value: 'text-red-600 dark:text-red-400' }
        : { box: 'bg-emerald-500/10 border-emerald-500/20', label: 'text-emerald-600 dark:text-emerald-500/70', value: 'text-emerald-600 dark:text-emerald-500' };
    return (
        <div data-testid="visit-costs-footer" className="@container flex flex-wrap items-stretch gap-2 pt-3 border-t border-slate-100 dark:border-slate-800/30">
            <ValueBox label="Serviços" value={servicesValue} tone={SERVICES_TONE} kind="services" onToggle={onToggleDetails} isOpen={openDetails === 'services'} />
            <ValueBox label="Materiais" value={materialsValue} tone={MATERIALS_TONE} kind="materials" onToggle={onToggleDetails} isOpen={openDetails === 'materials'} />
            <ValueBox label="Transporte" value={vehiclesValue} tone={VEHICLES_TONE} kind="vehicles" onToggle={onToggleDetails} isOpen={openDetails === 'vehicles'} />
            <div
                // Linha própria, em toda a largura, abaixo das caixas de valores.
                data-testid="visit-costs-total"
                className={`flex basis-full items-center justify-between gap-2 px-2.5 py-1.5 border rounded-xl ${totalTone.box}${reasonTitle ? ' cursor-help' : ''}`}
                title={reasonTitle}
            >
                <span className={`text-[8px] font-black uppercase leading-none ${totalTone.label}`}>
                    TOTAL{costsSuffix ? ` ${costsSuffix}` : ''}
                </span>
                <span className={`flex items-center gap-1 ${totalTone.value}`}>
                    {totalIcon ?? (costsIcon && (
                        <span data-testid="visit-costs-total-icon" className="material-symbols-outlined text-[14px] leading-none" aria-hidden="true">{costsIcon}</span>
                    ))}
                    <span data-testid="visit-costs-total-value" className="text-[13px] font-black leading-none tracking-tight">
                        {formatCurrency(totalValue || 0)}
                    </span>
                </span>
            </div>
            {rejectionText && (
                // Motivo da rejeição (ou do estorno) em toda a largura do card, abaixo dos valores.
                <div
                    data-testid="visit-costs-rejection-reason"
                    className="basis-full px-2.5 py-1.5 rounded-xl border bg-red-500/5 border-red-500/20 text-red-700 dark:text-red-300"
                >
                    <p className="text-[11px] leading-snug break-words min-w-0">
                        {rejectionText}
                    </p>
                </div>
            )}
        </div>
    );
};
