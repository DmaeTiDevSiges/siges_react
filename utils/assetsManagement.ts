import type { AssetCost, AssetFailure, AssetsManagementData, CostGroup, OrdersBreakdownItem, Period, ReturnWindow } from '../types/assetsManagement';

/**
 * Regras da Gestão de Ativos (docs/superpowers/specs/2026-12-23-gestao-ativos-design.md).
 * O banco entrega as falhas já classificadas; aqui se calculam retornos e agrupamentos.
 */

/** Com menos reparos que isso, o percentual da prestadora enganaria. */
export const MIN_REPAIRS_FOR_PERCENT = 5;
const ATTENTION_FAILURE_DAYS = 90;
const ATTENTION_MIN_FAILURES = 2;
const ATTENTION_ALERT_DAYS = 30;
const ATTENTION_LIMIT = 10;

export interface FailureEvent extends AssetFailure {
    /** Dias desde o término da falha anterior; `null` = primeira, ou parte do mesmo problema. */
    gapDays: number | null;
    isReturn: boolean;
}

export interface AssetFailureRow {
    assetId: string;
    assetName: string;
    unitName: string;
    typeName: string;
    brand: string;
    failures: number;
    returns: number;
    averageGap: number | null;
    cost: number;
    events: FailureEvent[];
}

export interface ProviderRow {
    providerId: string;
    name: string;
    repairs: number;
    returned: number;
    /** `null` com menos de MIN_REPAIRS_FOR_PERCENT reparos. */
    percent: number | null;
    /** As OS dos reparos, da mais recente à mais antiga. */
    items: OrdersBreakdownItem[];
}

export interface AttentionItem {
    assetId: string;
    assetName: string;
    unitName: string;
    recentFailures: number;
    daysSinceLast: number | null;
    alertDays: number | null;
}

/** Número do dia de calendário (o texto do banco já está no horário de São Paulo). */
const dayNumber = (value: string): number => Date.UTC(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, Number(value.slice(8, 10))) / 86_400_000;
const toDate = (day: number): string => new Date(day * 86_400_000).toISOString().slice(0, 10);
const inPeriod = (value: string, period: Period): boolean => value.slice(0, 10) >= period.start && value.slice(0, 10) <= period.end;
const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0);

const groupBy = <T>(items: T[], keyOf: (item: T) => string): Map<string, T[]> => {
    const groups = new Map<string, T[]>();
    for (const item of items) {
        const key = keyOf(item);
        const group = groups.get(key);
        if (group) group.push(item); else groups.set(key, [item]);
    }
    return groups;
};

const byNewest = (a: { startedAt: string }, b: { startedAt: string }): number => b.startedAt.localeCompare(a.startedAt);
const orderItem = ({ orderId, orderMask, startedAt, assetName, unitName, cause, cost }: AssetFailure): OrdersBreakdownItem =>
    ({ orderId, orderMask, startedAt, assetName, unitName, cause, cost });

/** Últimos 12 meses, terminando hoje. */
export const defaultPeriod = (today: string): Period => {
    const lastYear = Date.UTC(Number(today.slice(0, 4)) - 1, Number(today.slice(5, 7)) - 1, Number(today.slice(8, 10))) / 86_400_000;
    return { start: toDate(lastYear + 1), end: today };
};

/** Mesma quantidade de dias, terminando na véspera. */
export const previousPeriod = ({ start, end }: Period): Period => {
    const first = dayNumber(start);
    return { start: toDate(first - (dayNumber(end) - first + 1)), end: toDate(first - 1) };
};

interface Episode {
    failures: AssetFailure[];
    endDay: number;
    gapDays: number | null;
}

/** Junta as OS simultâneas ou do mesmo dia de um ativo: são o mesmo problema. */
const episodesOf = (failures: AssetFailure[]): Episode[] => {
    const episodes: Episode[] = [];
    for (const failure of [...failures].sort((a, b) => a.startedAt.localeCompare(b.startedAt))) {
        const start = dayNumber(failure.startedAt);
        const end = Math.max(start, dayNumber(failure.endedAt));
        const current = episodes[episodes.length - 1];
        if (current && start <= current.endDay) {
            current.failures.push(failure);
            current.endDay = Math.max(current.endDay, end);
        } else {
            episodes.push({ failures: [failure], endDay: end, gapDays: current ? start - current.endDay : null });
        }
    }
    return episodes;
};

export const failureRows = (failures: AssetFailure[], period: Period, window: ReturnWindow): AssetFailureRow[] => {
    const rows: AssetFailureRow[] = [];
    for (const list of groupBy(failures, item => item.assetId).values()) {
        const events = episodesOf(list)
            .flatMap(episode => episode.failures.map((failure, index): FailureEvent => {
                const gapDays = index === 0 ? episode.gapDays : null;
                return { ...failure, gapDays, isReturn: gapDays !== null && gapDays <= window };
            }))
            .filter(event => inPeriod(event.startedAt, period))
            .reverse();
        if (events.length === 0) continue;
        const gaps = events.flatMap(event => (event.gapDays === null ? [] : [event.gapDays]));
        const { assetId, assetName, unitName, typeName, brand } = events[0];
        rows.push({
            assetId, assetName, unitName, typeName, brand, events,
            failures: events.length,
            returns: events.filter(event => event.isReturn).length,
            averageGap: gaps.length ? Math.round(sum(gaps) / gaps.length) : null,
            cost: sum(events.map(event => event.cost)),
        });
    }
    return rows.sort((a, b) => b.returns - a.returns || b.failures - a.failures || b.cost - a.cost || a.assetName.localeCompare(b.assetName, 'pt-BR'));
};

/**
 * Reparo = problema corretivo resolvido no período, atribuído a quem terminou por último.
 * Só entra quando já passou o prazo inteiro para ele poder voltar.
 */
export const providerRows = (failures: AssetFailure[], period: Period, window: ReturnWindow, today: string): ProviderRow[] => {
    const rows = new Map<string, ProviderRow>();
    const corrective = failures.filter(item => item.kind === 'corrective');
    for (const list of groupBy(corrective, item => item.assetId).values()) {
        const episodes = episodesOf(list);
        episodes.forEach((episode, index) => {
            const last = episode.failures.reduce((best, item) => (item.endedAt > best.endedAt ? item : best));
            if (!inPeriod(last.startedAt, period) || dayNumber(today) - episode.endDay < window) return;
            const providerId = last.providerId ?? '';
            const row = rows.get(providerId) ?? { providerId, name: last.providerName || 'Sem prestadora', repairs: 0, returned: 0, percent: null, items: [] };
            const next = episodes[index + 1];
            const gap = next?.gapDays ?? null;
            const returned = gap !== null && gap <= window;
            row.repairs += 1;
            if (returned) row.returned += 1;
            row.items.push({
                ...orderItem(last),
                note: returned ? `Voltou em ${gap} ${gap === 1 ? 'dia' : 'dias'}, na OS ${next.failures[0].orderMask}` : 'Não voltou no prazo',
            });
            rows.set(providerId, row);
        });
    }
    return [...rows.values()]
        .map(row => ({ ...row, items: row.items.sort(byNewest), percent: row.repairs >= MIN_REPAIRS_FOR_PERCENT ? Math.round((row.returned / row.repairs) * 100) : null }))
        .sort((a, b) => b.returned - a.returned || b.repairs - a.repairs || a.name.localeCompare(b.name, 'pt-BR'));
};

export const causeCounts = (failures: AssetFailure[], period: Period): { cause: string; count: number; items: OrdersBreakdownItem[] }[] =>
    [...groupBy(failures.filter(item => inPeriod(item.startedAt, period)), item => item.cause)]
        .map(([cause, list]) => ({ cause, count: list.length, items: list.map(orderItem).sort(byNewest) }))
        .sort((a, b) => b.count - a.count || a.cause.localeCompare(b.cause, 'pt-BR'));

/** OS de falha com custo no período, mesmo as iniciadas antes dele; fecha com o custo total. */
export const failureCosts = (failures: AssetFailure[]): { cost: number; items: OrdersBreakdownItem[] } => ({
    cost: sum(failures.map(item => item.cost)),
    items: failures.filter(item => item.cost > 0).map(orderItem).sort(byNewest),
});

export const attentionItems = (data: AssetsManagementData, today: string): AttentionItem[] => {
    const now = dayNumber(today);
    const items = new Map<string, AttentionItem>();
    for (const [assetId, list] of groupBy(data.failures, item => item.assetId)) {
        const ages = list.map(item => now - dayNumber(item.startedAt)).filter(age => age >= 0 && age <= ATTENTION_FAILURE_DAYS);
        if (ages.length < ATTENTION_MIN_FAILURES) continue;
        items.set(assetId, { assetId, assetName: list[0].assetName, unitName: list[0].unitName, recentFailures: ages.length, daysSinceLast: Math.min(...ages), alertDays: null });
    }
    for (const [assetId, list] of groupBy(data.alerts, item => item.assetId)) {
        const alertDays = Math.max(...list.map(item => now - dayNumber(item.createdAt)));
        if (alertDays <= ATTENTION_ALERT_DAYS) continue;
        const existing = items.get(assetId);
        if (existing) existing.alertDays = alertDays;
        else items.set(assetId, { assetId, assetName: list[0].assetName, unitName: list[0].unitName, recentFailures: 0, daysSinceLast: null, alertDays });
    }
    return [...items.values()]
        .sort((a, b) => b.recentFailures - a.recentFailures || (a.daysSinceLast ?? 0) - (b.daysSinceLast ?? 0) || (b.alertDays ?? 0) - (a.alertDays ?? 0))
        .slice(0, ATTENTION_LIMIT);
};

const COST_GROUPS: Record<CostGroup, { key: (cost: AssetCost) => string; name: (cost: AssetCost) => string; empty: string }> = {
    asset: { key: cost => cost.assetId, name: cost => cost.assetName, empty: 'Sem nome' },
    unit: { key: cost => cost.unitId ?? '', name: cost => cost.unitName, empty: 'Sem unidade' },
    type: { key: cost => cost.typeName, name: cost => cost.typeName, empty: 'Sem tipo' },
    brand: { key: cost => cost.brand, name: cost => cost.brand, empty: 'Sem marca' },
};

export const costRows = (costs: AssetCost[], group: CostGroup): { key: string; name: string; cost: number }[] => {
    const { key, name, empty } = COST_GROUPS[group];
    return [...groupBy(costs.filter(cost => cost.isEquipment), key)]
        .map(([id, list]) => ({ key: id, name: name(list[0]) || empty, cost: sum(list.map(cost => cost.cost)) }))
        .sort((a, b) => b.cost - a.cost || a.name.localeCompare(b.name, 'pt-BR'));
};

export const costTotals = (costs: AssetCost[]): { total: number; equipment: number; other: number } => {
    const equipment = sum(costs.filter(cost => cost.isEquipment).map(cost => cost.cost));
    const other = sum(costs.filter(cost => !cost.isEquipment).map(cost => cost.cost));
    return { total: equipment + other, equipment, other };
};

/** Variação em %, sem casas; `null` quando não há base para comparar. */
export const variation = (current: number, previous: number): number | null =>
    previous === 0 ? null : Math.round(((current - previous) / previous) * 100);
