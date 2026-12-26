import type { DailyCell } from '../../../utils/dailyAvailability';

/** "2026-12-03" → "03/12" */
export const dayLabel = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/** Texto do dia para dica e leitor de tela: "03/12: 50%, sem informe novo, parcial". */
export const describeCell = (cell: DailyCell) => {
    if (cell.percentage === null) return `${dayLabel(cell.day)}: sem dados`;
    return [
        `${dayLabel(cell.day)}: ${cell.percentage}%`,
        cell.isCarried && 'sem informe novo',
        cell.isEstimated && 'estimado',
        cell.isPartial && 'parcial',
    ].filter(Boolean).join(', ');
};
