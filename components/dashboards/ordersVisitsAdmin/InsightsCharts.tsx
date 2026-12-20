import React from 'react';
import { formatCurrency } from '../../../utils/formatters';
import { StageAgingBucket } from '../../../utils/visitsStageAging';

export const InsightsDoughnut: React.FC<{ data: { label: string, value: number, color: string }[] }> = ({ data }) => {
    const total = data.reduce((acc, d) => acc + d.value, 0);
    let cumulativePercent = 0;

    const getCoordinatesForPercent = (percent: number) => {
        const x = Math.cos(2 * Math.PI * percent);
        const y = Math.sin(2 * Math.PI * percent);
        return [x, y];
    };

    return (
        <div className="relative flex items-center justify-center">
            <svg viewBox="-1 -1 2 2" className="w-32 h-32 -rotate-90 transform group-hover:scale-105 transition-transform duration-500">
                {data.map((slice, i) => {
                    if (total === 0) return null;
                    const percent = slice.value / total;
                    const [startX, startY] = getCoordinatesForPercent(cumulativePercent);
                    cumulativePercent += percent;
                    const [endX, endY] = getCoordinatesForPercent(cumulativePercent);
                    const largeArcFlag = percent > 0.5 ? 1 : 0;
                    const pathData = [
                        `M ${startX} ${startY}`,
                        `A 1 1 0 ${largeArcFlag} 1 ${endX} ${endY}`,
                        `L 0 0`,
                    ].join(' ');
                    return <path key={i} d={pathData} fill={slice.color} className="opacity-80 hover:opacity-100 transition-opacity cursor-help" />;
                })}
                <circle cx="0" cy="0" r="0.75" fill="currentColor" className="text-white dark:text-slate-800" />
            </svg>
            <div className="absolute flex flex-col items-center">
                <span className="text-[10px] font-black text-slate-400 uppercase leading-none mb-0.5">Total</span>
                <span className="text-sm font-black text-slate-900 dark:text-white">{formatCurrency(total).split(',')[0]}</span>
            </div>
        </div>
    );
};

interface InsightsBarProps {
    data: { label: string, value: number }[];
    /** Itens clicáveis (os demais são só leitura). */
    isClickable?: (label: string) => boolean;
    isActive?: (label: string) => boolean;
    onToggle?: (label: string) => void;
}

export const InsightsBar: React.FC<InsightsBarProps> = ({ data, isClickable, isActive, onToggle }) => {
    const maxValue = Math.max(...data.map(d => d.value), 1);
    return (
        <div className="flex flex-col gap-1 w-full">
            {data.slice(0, 5).map((item, i) => {
                const content = (
                    <>
                        <span className="flex justify-between items-end gap-3">
                            <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase truncate min-w-0" title={item.label}>{item.label}</span>
                            <span className="text-[10px] font-black text-slate-400 font-mono italic shrink-0">{formatCurrency(item.value)}</span>
                        </span>
                        <span className="block h-2 bg-slate-100 dark:bg-slate-800/50 rounded-full overflow-hidden">
                            <span
                                className="block h-full bg-primary rounded-full transition-all duration-1000"
                                style={{ width: `${(item.value / maxValue) * 100}%` }}
                            />
                        </span>
                    </>
                );
                if (!onToggle || !isClickable?.(item.label)) {
                    return <div key={i} className="flex flex-col gap-1.5 px-2 py-1">{content}</div>;
                }
                const active = !!isActive?.(item.label);
                return (
                    <button
                        key={i}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onToggle(item.label)}
                        className={`flex flex-col gap-1.5 w-full text-left rounded-lg px-2 py-1 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700/50 ${active ? 'bg-primary/10 ring-1 ring-primary' : ''}`}
                    >
                        {content}
                    </button>
                );
            })}
        </div>
    );
};

const AGING_BAR_COLOR: Record<StageAgingBucket['id'], string> = {
    d0_3: 'bg-primary',
    d4_7: 'bg-primary',
    d8_15: 'bg-amber-500',
    d16: 'bg-rose-600',
    unknown: 'bg-slate-400',
};

interface InsightsStageAgingProps {
    data: StageAgingBucket[];
    activeId: StageAgingBucket['id'] | null;
    onToggle: (id: StageAgingBucket['id']) => void;
}

/** Visitas por tempo parado na etapa atual; a barra mede a quantidade e o clique filtra a lista. */
export const InsightsStageAging: React.FC<InsightsStageAgingProps> = ({ data, activeId, onToggle }) => {
    const maxCount = Math.max(...data.map(d => d.count), 1);
    return (
        <div className="flex flex-col gap-1 w-full">
            {data.filter(item => item.count > 0).map(item => (
                <button
                    key={item.id}
                    type="button"
                    aria-pressed={activeId === item.id}
                    onClick={() => onToggle(item.id)}
                    className={`flex flex-col gap-1.5 w-full text-left rounded-lg px-2 py-1 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700/50 ${activeId === item.id ? 'bg-primary/10 ring-1 ring-primary' : ''}`}
                >
                    <div className="flex justify-between items-end gap-3">
                        <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase truncate min-w-0">{item.label}</span>
                        <span className="text-[10px] font-black text-slate-400 font-mono shrink-0">
                            <span className="text-slate-900 dark:text-white">{item.count} {item.count === 1 ? 'visita' : 'visitas'}</span>
                            {' · '}{formatCurrency(item.total)}
                        </span>
                    </div>
                    <div className="h-2 bg-slate-100 dark:bg-slate-800/50 rounded-full overflow-hidden">
                        <div
                            className={`h-full rounded-full transition-all duration-1000 ${AGING_BAR_COLOR[item.id]}`}
                            style={{ width: `${(item.count / maxCount) * 100}%` }}
                        />
                    </div>
                </button>
            ))}
        </div>
    );
};

export const InsightsMovementsBar: React.FC<{ data: { label: string; value: number; color: string }[] }> = ({ data }) => {
    const maxValue = Math.max(...data.map(d => d.value), 1);
    if (data.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center h-full gap-2 py-4">
                <span className="material-symbols-outlined text-slate-300 dark:text-slate-600 text-3xl">moving</span>
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">Sem movimentações</p>
            </div>
        );
    }
    return (
        <div className="flex flex-col gap-2.5 w-full">
            {data.slice(0, 5).map((item, i) => (
                <div key={i} className="flex flex-col gap-1 group/bar">
                    <div className="flex justify-between items-end">
                        <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase truncate pr-2 max-w-[70%]">{item.label}</span>
                        <span className="text-[10px] font-black text-slate-400 font-mono">{item.value} ativo{item.value !== 1 ? 's' : ''}</span>
                    </div>
                    <div className="h-2 bg-slate-100 dark:bg-slate-800/50 rounded-full overflow-hidden">
                        <div
                            className="h-full rounded-full transition-all duration-1000"
                            style={{
                                width: `${(item.value / maxValue) * 100}%`,
                                backgroundColor: item.color
                            }}
                        />
                    </div>
                </div>
            ))}
            {data.length > 5 && (
                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest text-center pt-1">
                    +{data.length - 5} tipo{data.length - 5 !== 1 ? 's' : ''} adicionais
                </p>
            )}
        </div>
    );
};
