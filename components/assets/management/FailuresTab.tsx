import React, { useMemo } from 'react';
import type { AssetsManagementData, OrdersBreakdownGroup, OrdersBreakdownItem, Period, ReturnWindow } from '../../../types/assetsManagement';
import { causeCounts, failureRows, providerRows } from '../../../utils/assetsManagement';
import { formatCurrency } from '../../../utils/formatters';
import { CARD, CELL_LABEL, HEADING, MUTED, choiceClass, plural } from './styles';

export interface FailuresTabProps {
    data: AssetsManagementData;
    period: Period;
    window: ReturnWindow;
    today: string;
    onWindowChange: (window: ReturnWindow) => void;
    onSelectAsset: (assetId: string) => void;
    onShowOrders: (group: OrdersBreakdownGroup, key: string | null, title: string) => void;
    onShowItems: (title: string, items: OrdersBreakdownItem[]) => void;
}

const WINDOWS: ReturnWindow[] = [30, 60, 90];
const GRID = 'md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_70px_80px_110px_120px] md:gap-3 md:items-center';

/** Rótulo só no celular; no computador vale o cabeçalho da tabela. */
const Cell: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
    <span className="flex justify-between gap-3 md:block md:text-right tabular-nums">
        <span className={`${CELL_LABEL} md:hidden`}>{label}</span>
        <span>{children}</span>
    </span>
);

export const FailuresTab: React.FC<FailuresTabProps> = ({ data, period, window, today, onWindowChange, onSelectAsset, onShowOrders, onShowItems }) => {
    const rows = useMemo(() => failureRows(data.failures, period, window), [data.failures, period, window]);
    const causes = useMemo(() => causeCounts(data.failures, period), [data.failures, period]);
    const providers = useMemo(() => providerRows(data.failures, period, window, today), [data.failures, period, window, today]);

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300">Contar como retorno em até</span>
                <div className="flex gap-2">
                    {WINDOWS.map(days => (
                        <button key={days} type="button" aria-pressed={window === days} onClick={() => onWindowChange(days)} className={choiceClass(window === days)}>{`${days} dias`}</button>
                    ))}
                </div>
                {data.ordersWithoutCause > 0 && (
                    <button type="button" onClick={() => onShowOrders('no_cause', null, 'OS sem causa')} className="min-h-[44px] text-xs text-left underline text-slate-600 dark:text-slate-300">
                        {`${data.ordersWithoutCause} OS sem causa no período não ${data.ordersWithoutCause === 1 ? 'entra' : 'entram'} na conta.`}
                    </button>
                )}
            </div>

            <section className={`${CARD} p-4`}>
                <h2 className={`${HEADING} mb-2`}>Equipamentos que mais voltam a falhar</h2>
                {rows.length === 0 ? (
                    <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">Nenhuma falha no período.</p>
                ) : (
                    <>
                        <div aria-hidden="true" className={`hidden ${GRID} pb-2 ${CELL_LABEL}`}>
                            <span>Ativo</span><span>Unidade</span><span className="text-right">Falhas</span><span className="text-right">Retornos</span>
                            <span className="text-right">Intervalo médio</span><span className="text-right">Custo</span>
                        </div>
                        <ul aria-label="Equipamentos que mais voltam a falhar">
                            {rows.map(row => (
                                <li key={row.assetId} className={`${GRID} py-3 border-t border-slate-100 dark:border-slate-800 space-y-1 md:space-y-0 text-xs text-slate-600 dark:text-slate-300`}>
                                    <button type="button" onClick={() => onSelectAsset(row.assetId)} className="min-h-[32px] text-left text-sm font-bold text-primary-dark dark:text-primary break-words hover:underline">{row.assetName}</button>
                                    <span className="block break-words">{row.unitName}</span>
                                    <Cell label="Falhas">{row.failures}</Cell>
                                    <Cell label="Retornos"><strong className={row.returns ? 'text-rose-600 dark:text-rose-400' : ''}>{row.returns}</strong></Cell>
                                    <Cell label="Intervalo médio">{row.averageGap === null ? 'sem repetição' : plural(row.averageGap, 'dia', 'dias')}</Cell>
                                    <Cell label="Custo">{formatCurrency(row.cost)}</Cell>
                                </li>
                            ))}
                        </ul>
                    </>
                )}
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <section className={`${CARD} p-4`}>
                    <h2 className={`${HEADING} mb-2`}>Causas das falhas</h2>
                    <ul aria-label="Causas das falhas" className="text-xs text-slate-600 dark:text-slate-300">
                        {causes.map(({ cause, count, items }) => (
                            <li key={cause}>
                                <button type="button" onClick={() => onShowItems(cause, items)} className="w-full min-h-[44px] py-1.5 text-left rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/40">
                                    <span className="flex justify-between gap-3"><span>{cause}</span><strong className="tabular-nums">{count}</strong></span>
                                    <span className="block h-2 mt-1 rounded bg-slate-100 dark:bg-slate-800">
                                        <span className="block h-2 rounded bg-primary" style={{ width: `${(count / causes[0].count) * 100}%` }} />
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                </section>
                <section className={`${CARD} p-4`}>
                    <h2 className={HEADING}>Reparos por prestadora</h2>
                    <p className={`${MUTED} mt-0.5 mb-2`}>{`Só causas corretivas com o prazo de ${window} dias já completo.`}</p>
                    {providers.length === 0 ? (
                        <p className="py-4 text-center text-sm text-slate-500 dark:text-slate-400">Nenhum reparo com o prazo completo.</p>
                    ) : (
                        <ul aria-label="Reparos por prestadora">
                            {providers.map(row => (
                                <li key={row.providerId} className="border-t border-slate-100 dark:border-slate-800">
                                    <button type="button" onClick={() => onShowItems(`Reparos: ${row.name}`, row.items)} className="w-full min-h-[44px] py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-left text-xs text-slate-600 dark:text-slate-300 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/40">
                                    <span className="font-bold text-slate-800 dark:text-white break-words min-w-0">{row.name}</span>
                                    <span className="tabular-nums">
                                        {`${plural(row.repairs, 'reparo', 'reparos')}, ${plural(row.returned, 'voltou', 'voltaram')} · `}
                                        {row.percent === null ? 'poucos reparos' : <strong>{`${row.percent}%`}</strong>}
                                    </span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            </div>
        </div>
    );
};
