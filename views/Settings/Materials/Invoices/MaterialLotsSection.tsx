import React, { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { dataService } from '../../../../services/dataService';
import { formatDateInBrazil } from '../../../../utils/formatters';
import { brl, qty } from './format';

const nf = (number: string) => (number === 'Saldo inicial' ? number : `NF ${number}`);

interface Props {
    materialId: string;
    /** Material com alguma entrada por nota: o saldo deixa de ser editável. */
    onControlledChange?: (controlled: boolean) => void;
}

/** Saldo por nota (ordem de consumo) e extrato de um material. */
export const MaterialLotsSection: React.FC<Props> = ({ materialId, onControlledChange }) => {
    const lots = useQuery({ queryKey: ['materialLots', materialId], queryFn: () => dataService.getMaterialLots(materialId) });
    const statement = useQuery({ queryKey: ['materialStatement', materialId], queryFn: () => dataService.getMaterialStatement(materialId) });
    const controlled = !!statement.data?.some(e => e.kind === 'entry');

    useEffect(() => { onControlledChange?.(controlled); }, [controlled, onControlledChange]);

    if (!controlled) return null;
    return (
        <section className="mt-4 space-y-4" aria-label="Estoque por nota fiscal">
            <div className="space-y-2">
                <h3 className="text-[11px] font-black text-slate-500 uppercase tracking-widest">Saldo por nota</h3>
                {(lots.data || []).length === 0 && <p className="text-xs text-slate-400">Sem saldo.</p>}
                {(lots.data || []).map(l => (
                    <p key={l.id} data-testid="material-lot" className="rounded-xl p-3 border border-slate-100 dark:border-slate-800 bg-white dark:bg-card-dark text-xs text-slate-700 dark:text-slate-200">
                        <strong>{nf(l.invoiceNumber || '')}</strong>{l.supplierName && ` · ${l.supplierName}`} · {l.warehouseName} · saldo {qty(l.balance || 0)} de {qty(l.quantity)} · {brl(l.unitPrice)}
                    </p>
                ))}
            </div>
            <div className="space-y-1">
                <h3 className="text-[11px] font-black text-slate-500 uppercase tracking-widest">Extrato</h3>
                {(statement.data || []).map((e, i) => (
                    <p key={i} data-testid="material-statement" className="text-xs text-slate-600 dark:text-slate-300">
                        {e.date ? formatDateInBrazil(e.date, 'date') : '—'} · <strong className={e.kind === 'entry' ? 'text-emerald-600' : 'text-indigo-600'}>{e.kind === 'entry' ? 'Entrada' : 'Uso'}</strong> {qty(e.quantity)} × {brl(e.unitPrice)} · {nf(e.invoiceNumber)}
                        {e.visitId && ` · Visita ${e.visitId}`}{e.assetDescription && ` · ${e.assetDescription}`}
                    </p>
                ))}
            </div>
        </section>
    );
};
