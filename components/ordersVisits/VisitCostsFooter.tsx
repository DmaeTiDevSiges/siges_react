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
    /** Substitui o ícone da situação financeira no total (ex.: botão de enviar ou de estornar). */
    totalIcon?: React.ReactNode;
    /** Com esta função, as caixas de valores (com valor) abrem/recolhem o detalhe. */
    onToggleDetails?: (kind: VisitCostsDetailsKind) => void;
    /** Detalhe aberto no momento (para a setinha e o aria-expanded). */
    openDetails?: VisitCostsDetailsKind | null;
}

/** Valor de um tipo de custo; vira botão quando abre um detalhe. Zerado, fica só o contorno. */
const ValueBox: React.FC<{
    label: string;
    value?: number;
    kind: VisitCostsDetailsKind;
    onToggle?: (kind: VisitCostsDetailsKind) => void;
    isOpen?: boolean;
}> = ({ label, value, kind, onToggle, isOpen = false }) => {
    const hasData = (Number(value) || 0) > 0;
    const body = (
        <>
            <span className={`flex h-4 items-center ${hasData ? 'text-fg/80' : 'text-fg-muted'}`}>
                {label}
                {onToggle && hasData && (
                    <span className={`material-symbols-outlined text-[14px]! leading-none! transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true">expand_more</span>
                )}
            </span>
            <span className={`text-right tabular-nums ${hasData ? 'font-bold text-fg' : 'text-fg-muted'}`}>{formatCurrency(value || 0)}</span>
        </>
    );
    // Larguras iguais; o valor nunca é cortado: sem espaço, a caixa cresce ou desce para a linha de baixo.
    // Valor à direita: abaixo do nome no cartão estreito, na mesma linha no largo.
    const boxClass = `flex min-w-max flex-[1_1_0] flex-col justify-between gap-x-2 rounded-xl border px-1.5 py-1.5 text-caption @min-[540px]:flex-row @min-[540px]:items-center @min-[540px]:px-2.5 ${hasData ? 'border-transparent bg-surface-2' : 'border-line'}`;
    if (!onToggle) return <div className={boxClass}>{body}</div>;
    return (
        <button
            type="button"
            aria-expanded={hasData ? isOpen : undefined}
            aria-disabled={hasData ? undefined : true}
            title={hasData ? undefined : 'Sem lançamentos'}
            onClick={(e) => {
                // Sem lançamento o clique não faz nada — nem abre a visita.
                e.stopPropagation();
                if (hasData) onToggle(kind);
            }}
            className={`${boxClass} text-left transition-colors ${hasData
                ? `cursor-pointer hover:brightness-95 ${isOpen ? 'ring-1 ring-fg-muted' : ''}`
                : 'cursor-default'}`}
        >
            {body}
        </button>
    );
};

/** Situação dos custos no total: a cor só aparece depois do envio. */
export const COSTS_STAGES: Record<string, { label: string; icon: string; box: string; text: string }> = {
    // Mesmos ícones dos cards de custos do painel de visitas; no rejeitado, o ⓘ indica o motivo no hover.
    pending: { label: 'Total a enviar', icon: 'receipt_long', box: 'bg-surface-2 border-line', text: 'text-fg' },
    waiting: { label: 'Total em análise', icon: 'hourglass_top', box: 'bg-blue-500/10 border-blue-500/20', text: 'text-blue-700 dark:text-blue-400' },
    approved: { label: 'Total aprovado', icon: 'check_circle', box: 'bg-emerald-500/10 border-emerald-500/20', text: 'text-emerald-700 dark:text-emerald-400' },
    rejected: { label: 'Total rejeitado', icon: 'info', box: 'bg-red-500/10 border-red-500/30', text: 'text-red-700 dark:text-red-400' },
};

/** Rodapé de custos dos cards da visita e dos ativos da visita. */
export const VisitCostsFooter: React.FC<Props> = ({ servicesValue, materialsValue, vehiclesValue, totalValue, processingId, costsStatus, rejectionReason, totalIcon, onToggleDetails, openDetails = null }) => {
    // Situação financeira no total (só na etapa financeira, processamento 5)
    const stage = processingId === 5 ? COSTS_STAGES[costsStatus || 'pending'] : undefined;
    const rejectionText = processingId === 5 && costsStatus === 'rejected' ? rejectionReason?.trim() || '' : '';
    const reasonTitle = rejectionText ? `Motivo: ${rejectionText}` : undefined;
    return (
        <div data-testid="visit-costs-footer" className="@container flex flex-wrap items-stretch gap-1.5 pt-3 border-t border-line">
            <ValueBox label="Serviços" value={servicesValue} kind="services" onToggle={onToggleDetails} isOpen={openDetails === 'services'} />
            <ValueBox label="Materiais" value={materialsValue} kind="materials" onToggle={onToggleDetails} isOpen={openDetails === 'materials'} />
            <ValueBox label="Transporte" value={vehiclesValue} kind="vehicles" onToggle={onToggleDetails} isOpen={openDetails === 'vehicles'} />
            <div
                // Linha própria, em toda a largura, abaixo das caixas de valores.
                data-testid="visit-costs-total"
                className={`flex min-h-12 basis-full items-center justify-between gap-2 px-2.5 py-1.5 border rounded-xl ${stage?.box ?? 'bg-surface-2 border-line'} ${stage?.text ?? 'text-fg'}${reasonTitle ? ' cursor-help' : ''}`}
                title={reasonTitle}
            >
                <span className="text-caption font-semibold">{stage?.label ?? 'Total'}</span>
                <span className="flex items-center gap-2">
                    {totalIcon ?? (stage && (
                        <span data-testid="visit-costs-total-icon" className="material-symbols-outlined text-[18px] leading-none" aria-hidden="true">{stage.icon}</span>
                    ))}
                    <span data-testid="visit-costs-total-value" className="text-base font-bold leading-none tabular-nums">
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
                    <p className="text-caption break-words min-w-0">
                        {rejectionText}
                    </p>
                </div>
            )}
        </div>
    );
};
