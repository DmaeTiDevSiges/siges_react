import React, { useMemo, useState } from 'react';
import type { AssetsManagementData, CostGroup } from '../../../types/assetsManagement';
import { costRows, costTotals, failureCosts } from '../../../utils/assetsManagement';
import { formatCurrency } from '../../../utils/formatters';
import type { FailuresTabProps } from './FailuresTab';
import { CARD, HEADING, MUTED, choiceClass } from './styles';

interface CostsTabProps {
    data: AssetsManagementData;
    group: CostGroup;
    onGroupChange: (group: CostGroup) => void;
    onShowOrders: FailuresTabProps['onShowOrders'];
    onShowItems: FailuresTabProps['onShowItems'];
}

const GROUPS: { id: CostGroup; label: string }[] = [
    { id: 'asset', label: 'Ativo' }, { id: 'unit', label: 'Unidade' }, { id: 'type', label: 'Tipo' }, { id: 'brand', label: 'Marca' },
];
const PAGE = 20;

export const CostsTab: React.FC<CostsTabProps> = ({ data, group, onGroupChange, onShowOrders, onShowItems }) => {
    const [limit, setLimit] = useState(PAGE);
    const totals = useMemo(() => costTotals(data.costs), [data.costs]);
    const rows = useMemo(() => costRows(data.costs, group), [data.costs, group]);
    const failures = useMemo(() => failureCosts(data.failures), [data.failures]);
    const max = rows[0]?.cost || 1;

    return (
        <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button type="button" onClick={() => onShowOrders('all', null, 'Custo total')} className={`${CARD} p-4 text-left flex flex-col gap-1 hover:border-primary/50 transition-colors`}>
                    <span className="text-[13px] font-bold text-slate-500 dark:text-slate-300">Custo total</span>
                    <span className="text-xl font-black tabular-nums text-slate-900 dark:text-white">{formatCurrency(totals.total)}</span>
                    <span className={MUTED}>sem custos rejeitados</span>
                </button>
                <button type="button" onClick={() => onShowOrders('equipment', null, 'Em equipamentos')} className={`${CARD} p-4 text-left flex flex-col gap-1 hover:border-primary/50 transition-colors`}>
                    <span className="text-[13px] font-bold text-slate-500 dark:text-slate-300">Em equipamentos</span>
                    <span className="text-xl font-black tabular-nums text-slate-900 dark:text-white">{formatCurrency(totals.equipment)}</span>
                </button>
                <button type="button" onClick={() => onShowItems('Só com falhas', failures.items)} className={`${CARD} p-4 text-left flex flex-col gap-1 hover:border-primary/50 transition-colors`}>
                    <span className="text-[13px] font-bold text-slate-500 dark:text-slate-300">Só com falhas</span>
                    <span className="text-xl font-black tabular-nums text-slate-900 dark:text-white">{formatCurrency(failures.cost)}</span>
                </button>
            </div>

            <section className={`${CARD} p-4`}>
                <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
                    <h2 className={HEADING}>Onde o dinheiro foi gasto</h2>
                    <div className="flex flex-wrap gap-2">
                        {GROUPS.map(({ id, label }) => (
                            <button key={id} type="button" aria-pressed={group === id} onClick={() => { onGroupChange(id); setLimit(PAGE); }} className={choiceClass(group === id)}>{label}</button>
                        ))}
                    </div>
                </div>
                {rows.length === 0 ? (
                    <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">Nenhum custo em equipamentos no período.</p>
                ) : (
                    <ul aria-label="Onde o dinheiro foi gasto">
                        {rows.slice(0, limit).map(row => (
                            <li key={row.key} className="border-t border-slate-100 dark:border-slate-800">
                                <button type="button" onClick={() => onShowOrders(group, row.key, row.name)} className="w-full min-h-[48px] py-2 text-left text-xs text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/40">
                                    <span className="flex justify-between gap-4"><span className="font-bold break-words min-w-0">{row.name}</span><strong className="tabular-nums whitespace-nowrap">{formatCurrency(row.cost)}</strong></span>
                                    <span className="block h-2 mt-1.5 rounded bg-slate-100 dark:bg-slate-800">
                                        <span className="block h-2 rounded bg-primary" style={{ width: `${(row.cost / max) * 100}%` }} />
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
                {rows.length > limit && (
                    <button type="button" onClick={() => setLimit(rows.length)} className="w-full min-h-[44px] text-xs font-bold text-primary-dark dark:text-primary">{`Mostrar todos (${rows.length})`}</button>
                )}
                {totals.other > 0 && (
                    <button type="button" onClick={() => onShowOrders('other', null, 'Não é equipamento')} className="w-full min-h-[48px] mt-1 pt-2 border-t-2 border-slate-200 dark:border-slate-700 flex justify-between gap-4 text-left text-xs text-slate-600 dark:text-slate-300">
                        <span>Não é equipamento (Diversos e Edificação)</span><strong className="tabular-nums whitespace-nowrap">{formatCurrency(totals.other)}</strong>
                    </button>
                )}
            </section>
        </div>
    );
};
