import React from 'react';
import { Card } from '../ui/Card';
import { Loading } from '../ui/Loading';
import { useBackToClose } from '../../hooks/useBackToClose';
import { useDialogA11y } from '../../hooks/useDialogA11y';
import { formatCurrency, getBrazilDateInputValue } from '../../utils/formatters';

export interface BatchFileVisitItem {
    id: string;
    mask: string;
    unitDescription?: string;
    totalValue: number;
}

export const PAYMENT_DOC_MAX_LENGTH = 100;

interface BatchFileVisitsModalProps {
    isOpen: boolean;
    visits: BatchFileVisitItem[];
    /** Visitas aprovadas do contrato que não podem ser arquivadas (ex.: ativos pendentes). */
    ineligibleCount: number;
    onClose: () => void;
    onConfirm: (params: { visitIds: string[]; paymentAt: string; paymentDoc?: string }) => Promise<void>;
}

export const BatchFileVisitsModal: React.FC<BatchFileVisitsModalProps> = ({ isOpen, visits, ineligibleCount, onClose, onConfirm }) => {
    const today = getBrazilDateInputValue();
    const [selected, setSelected] = React.useState<Set<string>>(() => new Set(visits.map(v => v.id)));
    const [paymentAt, setPaymentAt] = React.useState(today);
    const [paymentDoc, setPaymentDoc] = React.useState('');
    const [isSaving, setIsSaving] = React.useState(false);
    const dialogRef = React.useRef<HTMLDivElement>(null);

    // Cada abertura recomeça com tudo marcado e a data de hoje.
    React.useEffect(() => {
        if (!isOpen) return;
        setSelected(new Set(visits.map(v => v.id)));
        setPaymentAt(getBrazilDateInputValue());
        setPaymentDoc('');
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen]);

    useBackToClose(isOpen && !isSaving, onClose);
    useDialogA11y(isOpen && !isSaving, onClose, dialogRef);

    if (!isOpen) return null;

    const chosen = visits.filter(v => selected.has(v.id));
    const total = chosen.reduce((sum, v) => sum + (v.totalValue || 0), 0);
    const dateValid = /^\d{4}-\d{2}-\d{2}$/.test(paymentAt) && paymentAt <= today;
    const docValid = paymentDoc.trim().length <= PAYMENT_DOC_MAX_LENGTH;
    const canSubmit = chosen.length > 0 && dateValid && docValid && !isSaving;

    const toggle = (id: string) => setSelected(prev => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id); else next.add(id);
        return next;
    });

    const submit = async () => {
        if (!canSubmit) return;
        setIsSaving(true);
        try {
            await onConfirm({ visitIds: chosen.map(v => v.id), paymentAt, paymentDoc: paymentDoc.trim() || undefined });
        } finally {
            setIsSaving(false);
        }
    };

    const inputClass = 'w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200';

    return (
        <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Arquivar visitas aprovadas" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm pad-safe-4 outline-none" onClick={() => !isSaving && onClose()}>
            <div onClick={e => e.stopPropagation()} className="w-full max-w-lg">
                <Card className="relative bg-white dark:bg-slate-900 shadow-2xl rounded-[24px]! overflow-hidden">
                    <button type="button" onClick={onClose} disabled={isSaving} aria-label="Fechar" className="absolute top-4 right-4 z-10 w-9 h-9 flex items-center justify-center rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50">
                        <span className="material-symbols-outlined text-[22px]">close</span>
                    </button>
                    <div className="p-6 flex flex-col gap-4 max-h-[90vh] overflow-y-auto">
                        <h2 className="pr-10 text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
                            <span className="material-symbols-outlined text-emerald-600">inventory_2</span>
                            Arquivar visitas aprovadas
                        </h2>

                        {ineligibleCount > 0 && (
                            <p className="text-xs font-bold text-amber-600 bg-amber-50 dark:bg-amber-500/10 rounded-xl px-3 py-2">
                                {ineligibleCount} visita(s) não elegível(is) ficaram de fora (ativos ainda não aprovados).
                            </p>
                        )}

                        <ul className="flex flex-col gap-1 max-h-56 overflow-y-auto border border-slate-100 dark:border-slate-800 rounded-xl p-2">
                            {visits.map(v => (
                                <li key={v.id}>
                                    <label className="flex items-center gap-3 px-2 py-1.5 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer text-sm">
                                        <input type="checkbox" aria-label={v.mask} checked={selected.has(v.id)} onChange={() => toggle(v.id)} />
                                        <span className="font-bold text-slate-700 dark:text-slate-200">{v.mask}</span>
                                        <span className="flex-1 truncate text-slate-400 text-xs">{v.unitDescription}</span>
                                        <span className="font-semibold text-slate-600 dark:text-slate-300">{formatCurrency(v.totalValue || 0)}</span>
                                    </label>
                                </li>
                            ))}
                        </ul>

                        <p className="text-sm font-black text-slate-700 dark:text-slate-200 text-right">
                            {chosen.length} visita(s) · Total {formatCurrency(total)}
                        </p>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="flex flex-col gap-1">
                                <label htmlFor="batch-file-payment-at" className="text-[11px] font-black uppercase text-slate-400">Data do pagamento</label>
                                <input id="batch-file-payment-at" type="date" className={inputClass} value={paymentAt} max={today} onChange={e => setPaymentAt(e.target.value)} />
                                {!dateValid && <span className="text-[11px] text-rose-500 font-bold">Informe uma data que não seja futura.</span>}
                            </div>
                            <div className="flex flex-col gap-1">
                                <label htmlFor="batch-file-payment-doc" className="text-[11px] font-black uppercase text-slate-400">Documento (processo)</label>
                                <input id="batch-file-payment-doc" type="text" className={inputClass} value={paymentDoc} placeholder="Opcional" onChange={e => setPaymentDoc(e.target.value)} />
                                {!docValid && <span className="text-[11px] text-rose-500 font-bold">Máximo de {PAYMENT_DOC_MAX_LENGTH} caracteres.</span>}
                            </div>
                        </div>

                        <div className="flex flex-col gap-2 pt-2">
                            <button onClick={submit} disabled={!canSubmit} className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black uppercase tracking-widest text-sm rounded-2xl transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2">
                                {isSaving ? <Loading size="xs" /> : <span className="material-symbols-outlined text-[20px]">inventory_2</span>}
                                {isSaving ? 'Arquivando...' : `Arquivar ${chosen.length} visita(s)`}
                            </button>
                        </div>
                    </div>
                </Card>
            </div>
        </div>
    );
};
