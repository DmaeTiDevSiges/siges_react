import React from 'react';
import type { DailyCell } from '../../../utils/dailyAvailability';
import { dayLabel, describeCell } from './dailyAvailabilityLabels';

interface DailyAvailabilityChartProps {
    days: DailyCell[];
    onSelectDay: (day: string) => void;
}

const GRID = [100, 50, 0];

/** Linha do % do setor por dia (0 a 100). Dia sem dados interrompe a linha. */
export const DailyAvailabilityChart: React.FC<DailyAvailabilityChartProps> = ({ days, onSelectDay }) => {
    const x = (index: number) => index + 0.5;
    const path = days.map((cell, i) => {
        if (cell.percentage === null) return '';
        const isStart = i === 0 || days[i - 1].percentage === null;
        return `${isStart ? 'M' : 'L'}${x(i)} ${100 - cell.percentage}`;
    }).join(' ');

    return (
        <div className="flex gap-2">
            <div className="flex h-40 flex-col justify-between text-xs tabular-nums text-fg-muted" aria-hidden="true">
                {GRID.map(value => <span key={value} className="leading-none">{value}%</span>)}
            </div>
            <div className="min-w-0 flex-1 overflow-x-auto pb-1">
                <div className="relative" style={{ minWidth: `${days.length * 1.5}rem` }}>
                    <div className="relative h-40">
                        <svg viewBox={`0 0 ${days.length} 100`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
                            {GRID.map(value => (
                                <line key={value} x1={0} x2={days.length} y1={100 - value} y2={100 - value} className="stroke-line" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                            ))}
                            <path d={path} fill="none" className="stroke-brand" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                        </svg>
                        <div className="absolute inset-0 flex">
                            {days.map(cell => (
                                <button
                                    key={cell.day}
                                    type="button"
                                    title={describeCell(cell)}
                                    aria-label={`Gráfico, ${describeCell(cell)}`}
                                    onClick={() => onSelectDay(cell.day)}
                                    className="relative h-full flex-1 cursor-pointer rounded hover:bg-brand/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                                >
                                    {cell.percentage !== null && (
                                        <span
                                            className={`absolute left-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-brand ${cell.isPartial ? 'bg-surface' : 'bg-brand'}`}
                                            style={{ top: `${100 - cell.percentage}%` }}
                                        />
                                    )}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="mt-2 flex text-xs tabular-nums text-fg-muted" aria-hidden="true">
                        {days.map(cell => <span key={cell.day} className="flex-1 text-center">{dayLabel(cell.day).slice(0, 2)}</span>)}
                    </div>
                </div>
            </div>
        </div>
    );
};
