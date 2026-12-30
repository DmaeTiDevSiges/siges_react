import type { OrderBudgetOverview } from '../types';
import { budgetTotal } from './orderBudgets';

/**
 * Contas da aba Orçamentos de Gestão: pendências de aprovação e economia.
 * Valores somados em centavos (mesma regra de utils/orderBudgets).
 */

export interface BudgetFilters {
    /** Período das decisões, YYYY-MM-DD (inclusive). */
    start: string;
    end: string;
    /** Vazio = todos. */
    contractIds: string[];
}

/** Período padrão: do início do ano até hoje. */
export const defaultBudgetFilters = (today: string): BudgetFilters => ({ start: `${today.slice(0, 4)}-01-01`, end: today, contractIds: [] });

const DAY = 86_400_000;
const dayOf = (value: string) => Date.parse(`${value.slice(0, 10)}T00:00:00Z`);
const cents = (value: number) => Math.round(value * 100);

/** Dias inteiros desde o envio. */
export const daysWaiting = (submittedAt: string | undefined, today: string): number =>
    submittedAt ? Math.max(0, Math.round((dayOf(today) - dayOf(submittedAt)) / DAY)) : 0;

/** Faixas do tempo em análise: até 3 dias, de 4 a 7 e mais de 7. */
export type WaitingLevel = 'recent' | 'attention' | 'late';

export const waitingLevel = (days: number): WaitingLevel => (days <= 3 ? 'recent' : days <= 7 ? 'attention' : 'late');

/**
 * O contrato vale para todos. O período vale só para os concluídos: aprovados
 * (data da decisão) e cancelados (data do cancelamento). Rascunhos, em análise e
 * rejeitados ainda têm algo a fazer e aparecem sempre.
 */
export const filterBudgets = (items: OrderBudgetOverview[], filters: BudgetFilters) =>
    items.filter(item => {
        if (filters.contractIds.length && !filters.contractIds.includes(item.contractId ?? '')) return false;
        if (item.status !== 'approved' && item.status !== 'cancelled') return true;
        const closed = (item.status === 'cancelled' ? item.cancelledAt : item.decidedAt)?.slice(0, 10);
        return !!closed && closed >= filters.start && closed <= filters.end;
    });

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
    const drafts = items.filter(item => item.status === 'draft');
    const waiting = items.filter(item => item.status === 'waiting');
    const approved = items.filter(item => item.status === 'approved' && item.final);
    const rejected = items.filter(item => item.status === 'rejected');
    const cancelled = items.filter(item => item.status === 'cancelled');
    const aging: Record<WaitingLevel, number> = { recent: 0, attention: 0, late: 0 };
    for (const item of waiting) aging[waitingLevel(daysWaiting(item.submittedAt, today))] += 1;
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
        drafts: { count: drafts.length, total: sum(drafts.map(initialOf)) },
        waiting: {
            count: waiting.length,
            total: sum(waiting.map(initialOf)),
            oldestDays: waiting.reduce((max, item) => Math.max(max, daysWaiting(item.submittedAt, today)), 0),
            aging,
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
        cancelled: { count: cancelled.length, total: sum(cancelled.map(initialOf)) },
        byCompany: group(item => ({ id: item.companyId, name: item.companyDescription || `Empresa ${item.companyId}` })),
        byContract: group(item => ({ id: item.contractId ?? '', name: item.contractDescription })),
    };
};

export type BudgetsOverviewSummary = ReturnType<typeof summarizeOverview>;
