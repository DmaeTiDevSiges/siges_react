import type { OrderBudgetOverview } from '../types';
import { budgetTotal } from './orderBudgets';

/**
 * Contas da aba Orçamentos de Gestão: pendências de aprovação e economia.
 * Valores somados em centavos (mesma regra de utils/orderBudgets).
 */

export type BudgetPeriod = '30d' | '90d' | 'year' | 'all';

export const BUDGET_PERIODS: { value: BudgetPeriod; label: string }[] = [
    { value: '30d', label: 'Últimos 30 dias' },
    { value: '90d', label: 'Últimos 90 dias' },
    { value: 'year', label: 'Este ano' },
    { value: 'all', label: 'Tudo' },
];

export interface BudgetFilters {
    period: BudgetPeriod;
    /** `''` = todos */
    contractId: string;
    /** `''` = todas */
    companyId: string;
}

const DAY = 86_400_000;
const dayOf = (value: string) => Date.parse(`${value.slice(0, 10)}T00:00:00Z`);
const cents = (value: number) => Math.round(value * 100);

/** Primeiro dia do período (YYYY-MM-DD), ou null para "Tudo". `today` em YYYY-MM-DD. */
export const periodStart = (period: BudgetPeriod, today: string): string | null => {
    if (period === 'all') return null;
    if (period === 'year') return `${today.slice(0, 4)}-01-01`;
    const days = period === '30d' ? 29 : 89;
    return new Date(dayOf(today) - days * DAY).toISOString().slice(0, 10);
};

/** Dias inteiros desde o envio. */
export const daysWaiting = (submittedAt: string | undefined, today: string): number =>
    submittedAt ? Math.max(0, Math.round((dayOf(today) - dayOf(submittedAt)) / DAY)) : 0;

/**
 * Contrato e empresa valem para todos. O período vale só para os decididos
 * (pela data da decisão): o que está em análise aparece sempre.
 */
export const filterBudgets = (items: OrderBudgetOverview[], filters: BudgetFilters, today: string) => {
    const start = periodStart(filters.period, today);
    return items.filter(item =>
        (!filters.contractId || item.contractId === filters.contractId)
        && (!filters.companyId || item.companyId === filters.companyId)
        && (item.status === 'waiting' || !start || (!!item.decidedAt && item.decidedAt.slice(0, 10) >= start)));
};

export interface SavingsGroup {
    id: string;
    name: string;
    count: number;
    initial: number;
    final: number;
    /** inicial − final: positivo é economia. */
    savings: number;
}

const percentOf = (part: number, whole: number): number | null => (cents(whole) ? (cents(part) / cents(whole)) * 100 : null);

export const summarizeOverview = (items: OrderBudgetOverview[], today: string) => {
    const waiting = items.filter(item => item.status === 'waiting');
    const approved = items.filter(item => item.status === 'approved' && item.final);
    const rejected = items.filter(item => item.status === 'rejected');
    const sum = (values: number[]) => values.reduce((total, value) => total + cents(value), 0) / 100;

    const initialOf = (item: OrderBudgetOverview) => budgetTotal(item.initial);
    const finalOf = (item: OrderBudgetOverview) => budgetTotal(item.final!);
    const diffs = approved.map(item => cents(initialOf(item)) - cents(finalOf(item)));
    const approvedInitial = sum(approved.map(initialOf));
    const approvedFinal = sum(approved.map(finalOf));
    const savings = (cents(approvedInitial) - cents(approvedFinal)) / 100;

    const group = (key: (item: OrderBudgetOverview) => { id: string; name: string }): SavingsGroup[] => {
        const map = new Map<string, SavingsGroup>();
        for (const item of approved) {
            const { id, name } = key(item);
            const current = map.get(id) ?? { id, name, count: 0, initial: 0, final: 0, savings: 0 };
            current.count += 1;
            current.initial = (cents(current.initial) + cents(initialOf(item))) / 100;
            current.final = (cents(current.final) + cents(finalOf(item))) / 100;
            current.savings = (cents(current.initial) - cents(current.final)) / 100;
            map.set(id, current);
        }
        return [...map.values()].sort((a, b) => b.savings - a.savings);
    };

    return {
        waiting: {
            count: waiting.length,
            total: sum(waiting.map(initialOf)),
            oldestDays: waiting.reduce((max, item) => Math.max(max, daysWaiting(item.submittedAt, today)), 0),
        },
        approved: {
            count: approved.length,
            initial: approvedInitial,
            final: approvedFinal,
            /** Líquida: inicial − final. */
            savings,
            savingsPercent: percentOf(savings, approvedInitial),
            /** Só os que ficaram mais baratos / mais caros, para um não esconder o outro. */
            cheaper: { count: diffs.filter(d => d > 0).length, value: diffs.filter(d => d > 0).reduce((a, b) => a + b, 0) / 100 },
            pricier: { count: diffs.filter(d => d < 0).length, value: -diffs.filter(d => d < 0).reduce((a, b) => a + b, 0) / 100 },
        },
        rejected: { count: rejected.length, total: sum(rejected.map(initialOf)) },
        byCompany: group(item => ({ id: item.companyId, name: item.companyDescription || `Empresa ${item.companyId}` })),
        byContract: group(item => ({ id: item.contractId ?? '', name: item.contractDescription })),
    };
};

export type BudgetsOverviewSummary = ReturnType<typeof summarizeOverview>;
