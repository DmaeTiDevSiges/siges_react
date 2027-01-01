import { formatCurrency, formatDateInBrazil, parseBrazilDate } from './formatters';

/** Central de Gestão: números do mês, das semanas e dos painéis. Regras em docs/PLANO_CENTRAL_GESTAO.md. */

export interface CentralWeek { start: string; opened: number; done: number }
export interface CentralOrdersMonth {
    open: number;
    done: number;
    donePrevious: number;
    /** Dias entre a autorização e a conclusão; null = nenhuma OS concluída com data. */
    lead: number | null;
    leadPrevious: number | null;
    weeks: CentralWeek[];
}
export interface CentralAvailabilityMonth { current: number | null; previous: number | null }
export interface CentralVisitsMonth { cost: number; costPrevious: number; visits: number }

export type DeltaTone = 'danger' | 'success' | 'warning' | 'neutral';
export interface MonthMetric { value: string; delta: string; tone: DeltaTone }

const decimal = (value: number, digits = 1) => value.toLocaleString('pt-BR', { maximumFractionDigits: digits });
const round = (value: number, digits = 1) => Math.round(value * 10 ** digits) / 10 ** digits;

/** "R$ 86,4 mil"; abaixo de mil, com centavos. */
export const shortCurrency = (value: number): string => {
    const abs = Math.abs(value);
    if (abs >= 999_950) return `R$ ${decimal(value / 1_000_000)} mi`;
    if (abs >= 1000) return `R$ ${decimal(value / 1000)} mil`;
    return formatCurrency(value);
};

/** Período comparado: do dia 1 até hoje contra os mesmos dias do mês anterior. `today`: "2026-12-31". */
export const monthPeriods = (today: string) => {
    const [year, month, day] = today.split('-').map(Number);
    const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const [py, pm] = month === 1 ? [year - 1, 12] : [year, month - 1];
    const previousLast = new Date(Date.UTC(py, pm, 0)).getUTCDate();
    return {
        start: iso(year, month, 1),
        previousStart: iso(py, pm, 1),
        previousEnd: iso(py, pm, Math.min(day, previousLast)),
    };
};

export const monthName = (date: string) => formatDateInBrazil(date, 'date', undefined, { month: 'long' });
/** "28/12" */
export const weekLabel = (start: string) => formatDateInBrazil(parseBrazilDate(start), 'date', undefined, { day: 'numeric', month: 'numeric' });

const without = (previousMonth: string): Pick<MonthMetric, 'delta' | 'tone'> => ({ delta: `Sem dados de ${previousMonth}`, tone: 'neutral' });
const same = (previousMonth: string): Pick<MonthMetric, 'delta' | 'tone'> => ({ delta: `Igual a ${previousMonth}`, tone: 'neutral' });

export const availabilityMetric = ({ current, previous }: CentralAvailabilityMonth, previousMonth: string): MonthMetric => {
    if (current === null) return { value: '—', delta: 'Sem leituras no mês', tone: 'neutral' };
    const value = `${decimal(current)}%`;
    if (previous === null) return { value, ...without(previousMonth) };
    const diff = round(current - previous);
    if (diff === 0) return { value, ...same(previousMonth) };
    const size = Math.abs(diff);
    return { value, delta: `${decimal(size)} ${size < 2 ? 'ponto' : 'pontos'} a ${diff > 0 ? 'mais' : 'menos'}`, tone: diff > 0 ? 'success' : 'danger' };
};

export const doneMetric = ({ done, donePrevious }: CentralOrdersMonth, previousMonth: string): MonthMetric => {
    const diff = done - donePrevious;
    if (diff === 0) return { value: decimal(done), ...same(previousMonth) };
    return { value: decimal(done), delta: `${decimal(Math.abs(diff))} a ${diff > 0 ? 'mais' : 'menos'}`, tone: diff > 0 ? 'success' : 'warning' };
};

const daysCount = (value: number) => `${decimal(value)} ${value < 2 ? 'dia' : 'dias'}`;

export const leadMetric = ({ lead, leadPrevious }: CentralOrdersMonth, previousMonth: string): MonthMetric => {
    if (lead === null) return { value: '—', delta: 'Nenhuma OS concluída com data', tone: 'neutral' };
    const value = daysCount(round(lead));
    if (leadPrevious === null) return { value, ...without(previousMonth) };
    const diff = round(lead - leadPrevious);
    if (diff === 0) return { value, ...same(previousMonth) };
    return { value, delta: `${daysCount(Math.abs(diff))} mais ${diff < 0 ? 'rápido' : 'lento'}`, tone: diff < 0 ? 'success' : 'warning' };
};

export const costMetric = ({ cost, costPrevious }: CentralVisitsMonth, previousMonth: string): MonthMetric => {
    const value = shortCurrency(cost);
    if (costPrevious <= 0) return { value, ...without(previousMonth) };
    const diff = Math.round((cost / costPrevious - 1) * 100);
    if (diff === 0) return { value, ...same(previousMonth) };
    return { value, delta: `${decimal(Math.abs(diff))}% a ${diff > 0 ? 'mais' : 'menos'}`, tone: diff > 0 ? 'warning' : 'success' };
};

/** Saldo das duas últimas semanas: abertas menos concluídas. */
export const queueTitle = (weeks: CentralWeek[]): string => {
    const diff = weeks.slice(-2).reduce((sum, w) => sum + w.opened - w.done, 0);
    if (diff === 0) return 'A fila ficou estável nas duas últimas semanas';
    return `A fila ${diff > 0 ? 'cresceu' : 'diminuiu'} ${decimal(Math.abs(diff))} OS nas duas últimas semanas`;
};
