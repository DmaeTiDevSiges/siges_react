import React, { useMemo } from 'react';
import type { AssetsManagementData, Period, ReturnWindow } from '../../../types/assetsManagement';
import { attentionItems, costTotals, failureRows, previousPeriod, variation, type AssetFailureRow, type AttentionItem } from '../../../utils/assetsManagement';
import { formatCurrency } from '../../../utils/formatters';
import { CARD, HEADING, MUTED, plural } from './styles';

interface OverviewTabProps {
    data: AssetsManagementData;
    period: Period;
    window: ReturnWindow;
    today: string;
    onGoTo: (tab: 'failures' | 'costs') => void;
    onSelectAsset: (assetId: string) => void;
    onShowAlerts: () => void;
}

const countFailures = (rows: AssetFailureRow[]) => rows.reduce((total, row) => total + row.failures, 0);
const countReturning = (rows: AssetFailureRow[]) => rows.filter(row => row.returns > 0).length;

const comparison = (current: number, previous: number): string => {
    const change = variation(current, previous);
    if (change === null) return 'sem comparação';
    return `${change > 0 ? '+' : ''}${change}% sobre o período anterior`;
};

const reasons = (item: AttentionItem): string => [
    item.recentFailures > 0 && `${item.recentFailures} falhas em 90 dias, ${item.daysSinceLast === 0 ? 'última hoje' : `última há ${plural(item.daysSinceLast ?? 0, 'dia', 'dias')}`}`,
    item.alertDays !== null && `alerta aberto há ${item.alertDays} dias`,
].filter(Boolean).join('; ');

const SummaryCard: React.FC<{ label: string; value: string; note: string; tone?: string; onClick?: () => void }> = ({ label, value, note, tone = 'text-slate-900 dark:text-white', onClick }) => {
    const content = (
        <>
            <span className="text-[13px] font-bold text-slate-500 dark:text-slate-300">{label}</span>
            <span className={`text-2xl font-black tabular-nums ${tone}`}>{value}</span>
            <span className={MUTED}>{note}</span>
        </>
    );
    const className = `${CARD} p-4 flex flex-col gap-1 text-left`;
    return onClick
        ? <button type="button" onClick={onClick} className={`${className} hover:border-primary/50 transition-colors`}>{content}</button>
        : <div className={className}>{content}</div>;
};

export const OverviewTab: React.FC<OverviewTabProps> = ({ data, period, window, today, onGoTo, onSelectAsset, onShowAlerts }) => {
    const rows = useMemo(() => failureRows(data.failures, period, window), [data.failures, period, window]);
    const previous = useMemo(() => failureRows(data.failures, previousPeriod(period), window), [data.failures, period, window]);
    const attention = useMemo(() => attentionItems(data, today), [data, today]);
    const { total } = costTotals(data.costs);

    return (
        <div className="space-y-4">
            <div role="group" aria-label="Resumo" className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3">
                <SummaryCard label="Falhas" value={String(countFailures(rows))} note={comparison(countFailures(rows), countFailures(previous))} onClick={() => onGoTo('failures')} />
                <SummaryCard label="Ativos com retorno" value={String(countReturning(rows))} tone="text-rose-600 dark:text-rose-400"
                    note={comparison(countReturning(rows), countReturning(previous))} onClick={() => onGoTo('failures')} />
                <SummaryCard label="Custo total" value={formatCurrency(total)} note={comparison(total, data.previousCost)} onClick={() => onGoTo('costs')} />
                <SummaryCard label="Alertas abertos" value={String(data.alerts.length)} tone="text-amber-600 dark:text-amber-400" note="situação de hoje" onClick={onShowAlerts} />
            </div>

            <section className={`${CARD} p-4`}>
                <h2 className={HEADING}>Precisa de atenção</h2>
                <p className={`${MUTED} mt-0.5 mb-2`}>Duas ou mais falhas em 90 dias, ou alerta aberto há mais de 30 dias.</p>
                {attention.length === 0 ? (
                    <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">Nenhum equipamento precisa de atenção no momento.</p>
                ) : (
                    <ul aria-label="Precisa de atenção">
                        {attention.map(item => (
                            <li key={item.assetId} className="border-t border-slate-100 dark:border-slate-800">
                                <button type="button" onClick={() => onSelectAsset(item.assetId)}
                                    className="w-full min-h-[56px] py-2 px-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-left rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/40">
                                    <span className="flex-1 basis-56 min-w-0">
                                        <span className="block text-sm font-bold text-slate-800 dark:text-white break-words">{item.assetName}</span>
                                        <span className={MUTED}>{item.unitName}</span>
                                    </span>
                                    <span className="flex-1 basis-56 min-w-0 text-xs text-slate-600 dark:text-slate-300">{reasons(item)}</span>
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </div>
    );
};
