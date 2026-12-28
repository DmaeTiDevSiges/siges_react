import React from 'react';
import type { LaunchOrigin, OrderVisitAssetMaterial } from '../../../types';
import { brl } from './CostFields';
import { groupOrigins, invoiceTitle } from '../../../utils/launchOrigins';

interface Props {
    material: OrderVisitAssetMaterial;
    origins: LaunchOrigin[];
    /** Com ele, o número da nota vira link. */
    onOpenInvoice?: (invoiceId: string) => void;
    /** Fonte do fornecedor, para acompanhar a do card onde aparece. */
    supplierClassName?: string;
    /** Mostra o A/D do material na linha da nota (onde não há o campo A/D). */
    showAdFactor?: boolean;
}

/** Situação de estoque de um material lançado: notas de origem, pendência e preço. */
export const MaterialStockInfo: React.FC<Props> = ({ material, origins, onOpenInvoice, supplierClassName = 'font-bold text-slate-700 dark:text-slate-200', showAdFactor }) => {
    const pending = material.stockPendingQty || 0;
    const provisional = material.id.startsWith('tmp:');
    if (!pending && !provisional && !material.isPriceManual && origins.length === 0) return null;
    return (
        <div className="space-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {groupOrigins(origins).map(group => (
                <div key={group.supplierName} data-testid="origin-row" className="flex items-start justify-between gap-3">
                    <p className={`min-w-0 ${supplierClassName}`}>{group.supplierName}</p>
                    <div className="shrink-0 text-right tabular-nums">
                        {group.lines.map(l => (
                            <p key={`${l.invoiceId}-${l.invoiceNumber}-${l.unitPrice}`}>
                                {l.invoiceId && onOpenInvoice
                                    ? <button type="button" onClick={() => onOpenInvoice(l.invoiceId!)} className="font-bold text-primary underline">{invoiceTitle(l.invoiceNumber)}</button>
                                    : invoiceTitle(l.invoiceNumber)} · {l.quantity.toLocaleString('pt-BR')} × {brl(l.unitPrice)}{showAdFactor && ` · A/D ${(material.discount ?? 1).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 })}`}
                            </p>
                        ))}
                    </div>
                </div>
            ))}
            {pending > 0 && <p className="font-bold text-amber-600">Pendente de nota: {pending.toLocaleString('pt-BR')}</p>}
            {material.isPriceManual && <p>Preço manual</p>}
            {provisional && <p className="font-bold text-amber-600">Preço provisório até sincronizar</p>}
        </div>
    );
};
