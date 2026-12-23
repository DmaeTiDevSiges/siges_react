import React, { useRef } from 'react';
import { createPortal } from 'react-dom';
import { useBackToClose } from '../../../hooks/useBackToClose';
import { useDialogA11y } from '../../../hooks/useDialogA11y';
import type { AssetFailureRow, FailureEvent } from '../../../utils/assetsManagement';
import { formatCurrency, formatDateInBrazil } from '../../../utils/formatters';
import { Button } from '../../ui/Button';
import { IconButton } from '../../ui/IconButton';
import { MUTED, plural } from './styles';

interface AssetFailuresPanelProps {
    row: AssetFailureRow | null;
    onClose: () => void;
    onOpenOrder: (orderId: string) => void;
    onOpenAsset: (assetId: string) => void;
}

const gapText = (event: FailureEvent): string | null =>
    event.gapDays === null ? null : `${event.isReturn ? 'Retorno: ' : ''}${plural(event.gapDays, 'dia', 'dias')} depois da falha anterior`;

/** Painel lateral com as falhas de um ativo no período. */
export const AssetFailuresPanel: React.FC<AssetFailuresPanelProps> = ({ row, onClose, onOpenOrder, onOpenAsset }) => {
    const panelRef = useRef<HTMLDivElement>(null);
    useBackToClose(!!row, onClose);
    useDialogA11y(!!row, onClose, panelRef);
    if (!row) return null;

    return createPortal(
        <div className="fixed inset-0 z-9999 flex justify-end">
            <div className="absolute inset-0 bg-slate-900/60" onClick={onClose} />
            <div ref={panelRef} role="dialog" aria-modal="true" aria-label={row.assetName} tabIndex={-1}
                className="relative w-full max-w-md h-full overflow-y-auto bg-white dark:bg-card-dark p-5 outline-none safe-area-top safe-area-bottom">
                <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                        <h2 className="text-lg font-black text-slate-900 dark:text-white break-words">{row.assetName}</h2>
                        <p className={MUTED}>{[row.unitName, row.typeName, row.brand].filter(Boolean).join(' · ')}</p>
                    </div>
                    <IconButton icon="close" onClick={onClose} variant="ghost" size="sm" ariaLabel="Fechar" />
                </div>
                <p className="mt-4 text-sm font-bold text-slate-700 dark:text-slate-200">{`${plural(row.failures, 'falha', 'falhas')} no período, ${formatCurrency(row.cost)}`}</p>
                <ul className="mt-2">
                    {row.events.map(event => {
                        const gap = gapText(event);
                        return (
                            <li key={event.orderId} className="py-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                                <span className="flex justify-between gap-3 text-sm font-bold text-slate-800 dark:text-white">
                                    <span>{formatDateInBrazil(event.startedAt, 'date')}</span><span className="tabular-nums">{formatCurrency(event.cost)}</span>
                                </span>
                                <span className="block">{[event.cause, event.providerName].filter(Boolean).join(' · ')}</span>
                                {gap && <span className={`block font-bold ${event.isReturn ? 'text-rose-600 dark:text-rose-400' : ''}`}>{gap}</span>}
                                <button type="button" onClick={() => onOpenOrder(event.orderId)} className="min-h-[36px] font-bold text-primary-dark dark:text-primary hover:underline">{`Abrir OS ${event.orderMask}`}</button>
                            </li>
                        );
                    })}
                </ul>
                <Button type="button" variant="secondary" onClick={() => onOpenAsset(row.assetId)} className="w-full mt-2">Abrir ficha do ativo</Button>
            </div>
        </div>,
        document.body,
    );
};
