/**
 * Gestão > Visitas — regras de seleção de etapas e resumo (contadores, totais,
 * gráficos, ids de apropriação).
 *
 * A fonte principal é o RPC fn_orders_visits_dashboard_summary (migration
 * 20261114). Estas funções reproduzem as MESMAS regras no navegador e são usadas:
 *   • como fallback, enquanto o RPC não existir no banco;
 *   • nos testes de paridade com o SQL.
 */

export interface VisitsSummaryRow {
    id: string;
    ovProcessingId?: number | null;
    ovCostsStatus?: string | null;
    isFiled?: boolean | null;
    totalValue?: number | null;
    planLabel?: string | null;
    unitLabel?: string | null;
    causeLabel?: string | null;
    ovStartedAt?: string | null;
}

export interface CountTotal {
    count: number;
    total: number;
}

export interface VisitsDashboardSummary {
    all: CountTotal;
    stages: Record<string, CountTotal>;
    costsRejected: CountTotal;
    costsPending: CountTotal;
    costsWaiting: CountTotal;
    selection: { count: number };
    composition: { label: string; value: number }[];
    trend: { day: string; count: number }[];
    units: { label: string; value: number }[];
    /** Total por causa da OS (seleção). */
    causes: { label: string; value: number }[];
    appropriationIds: string[];
}

export interface ProcessingSelection {
    /** true = todas as etapas (sem filtro). */
    isAll: boolean;
    /** Valores marcados: ids de etapa ('1'..'n'), 'costs-pending', 'costs-waiting', 'costs-rejected'. */
    selection: string[];
}

export const EMPTY_VISITS_SUMMARY: VisitsDashboardSummary = {
    all: { count: 0, total: 0 },
    stages: {},
    costsRejected: { count: 0, total: 0 },
    costsPending: { count: 0, total: 0 },
    costsWaiting: { count: 0, total: 0 },
    selection: { count: 0 },
    composition: [],
    trend: [],
    units: [],
    causes: [],
    appropriationIds: [],
};

/** A enviar (pendentes) x enviados, aguardando o cliente (em análise). */
const isCostsPending = (costs?: string | null) => !costs || costs === 'pending';
const isCostsWaiting = (costs?: string | null) => costs === 'waiting';

/** Arquivada (etapa 6) = processamento 5 com is_filed; deixa de contar como Aprovada. */
const effectiveStage = (row: Pick<VisitsSummaryRow, 'ovProcessingId' | 'isFiled'>) =>
    row.ovProcessingId === 5 && row.isFiled ? 6 : row.ovProcessingId;

/** O card Arquivada não depende de existir a linha 6 em cfg_orders_visits_processing. */
export function withArchivedStage<T extends { id: number }>(stages: T[]): (T | { id: number; description: string; icon: string; icon_color: string; bg_color: string })[] {
    if (stages.length === 0 || stages.some(s => s.id === 6)) return stages;
    return [...stages, { id: 6, description: 'Arquivada', icon: 'inventory_2', icon_color: '', bg_color: '' }];
}

/**
 * Converte o estado da tela (['all'] ou lista de valores; allStageIds = todos os
 * valores possíveis, incluindo 'all') no par isAll/selection do RPC.
 */
export function toProcessingSelection(selected: string[], allStageIds: string[]): ProcessingSelection {
    const isAll = selected.includes('all') || (allStageIds.length > 0 && selected.length === allStageIds.length);
    return { isAll, selection: selected.filter(v => v !== 'all') };
}

/** A visita entra na lista com as etapas selecionadas? */
export function matchesProcessingSelection(
    row: Pick<VisitsSummaryRow, 'ovProcessingId' | 'ovCostsStatus' | 'isFiled'>,
    { isAll, selection }: ProcessingSelection
): boolean {
    if (isAll) return true;
    const proc = effectiveStage(row);
    if (proc != null && selection.includes(String(proc))) return true;
    if (selection.includes('costs-pending') && proc === 5 && isCostsPending(row.ovCostsStatus)) return true;
    if (selection.includes('costs-waiting') && proc === 5 && isCostsWaiting(row.ovCostsStatus)) return true;
    if (selection.includes('costs-rejected') && proc === 5 && row.ovCostsStatus === 'rejected') return true;
    return false;
}

/** Visitas usadas nas apropriações (serviços/materiais/veículos/movimentações). */
function matchesAppropriation(row: VisitsSummaryRow, selection: string[], isAll = false): boolean {
    if (isAll) return true;
    if (selection.includes('5')) return row.ovCostsStatus === 'approved';
    const pending = selection.includes('costs-pending');
    const waiting = selection.includes('costs-waiting');
    if (pending || waiting) {
        return (pending && isCostsPending(row.ovCostsStatus)) || (waiting && isCostsWaiting(row.ovCostsStatus));
    }
    if (selection.includes('costs-rejected')) return row.ovCostsStatus === 'rejected';
    return true;
}

const sumTotals = (rows: VisitsSummaryRow[]) => rows.reduce((acc, r) => acc + (Number(r.totalValue) || 0), 0);

const groupSum = (rows: VisitsSummaryRow[], label: (r: VisitsSummaryRow) => string) => {
    const map = new Map<string, number>();
    rows.forEach(r => map.set(label(r), (map.get(label(r)) || 0) + (Number(r.totalValue) || 0)));
    return Array.from(map.entries())
        .map(([l, value]) => ({ label: l, value }))
        .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
};

/**
 * Resumo da tela a partir das linhas JÁ filtradas por período/filtros/busca.
 * Mesmo resultado de fn_orders_visits_dashboard_summary.
 */
export function computeVisitsSummary(base: VisitsSummaryRow[], sel: ProcessingSelection): VisitsDashboardSummary {
    const stages: Record<string, CountTotal> = {};
    base.forEach(r => {
        const proc = effectiveStage(r);
        if (proc == null) return;
        const key = String(proc);
        const entry = stages[key] || (stages[key] = { count: 0, total: 0 });
        entry.count += 1;
        if (proc !== 5 || r.ovCostsStatus === 'approved') entry.total += Number(r.totalValue) || 0;
    });

    const rejected = base.filter(r => effectiveStage(r) === 5 && r.ovCostsStatus === 'rejected');
    const pending = base.filter(r => effectiveStage(r) === 5 && isCostsPending(r.ovCostsStatus));
    const waiting = base.filter(r => effectiveStage(r) === 5 && isCostsWaiting(r.ovCostsStatus));
    const selected = base.filter(r => matchesProcessingSelection(r, sel));

    const daily = new Map<string, number>();
    selected.forEach(r => {
        if (!r.ovStartedAt) return;
        const day = r.ovStartedAt.slice(0, 10);
        daily.set(day, (daily.get(day) || 0) + 1);
    });
    const trend = Array.from(daily.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .slice(-10)
        .map(([day, count]) => ({ day, count }));

    return {
        all: { count: base.length, total: sumTotals(base) },
        stages,
        costsRejected: { count: rejected.length, total: sumTotals(rejected) },
        costsPending: { count: pending.length, total: sumTotals(pending) },
        costsWaiting: { count: waiting.length, total: sumTotals(waiting) },
        selection: { count: selected.length },
        composition: groupSum(selected, r => r.planLabel || 'Sem Plano'),
        trend,
        units: groupSum(selected, r => r.unitLabel || 'Sem Unidade'),
        causes: groupSum(selected, r => r.causeLabel || 'Sem Causa'),
        appropriationIds: selected
            .filter(r => matchesAppropriation(r, sel.selection, sel.isAll))
            .map(r => String(r.id))
            .sort((a, b) => Number(a) - Number(b)),
    };
}

/** Normaliza o JSON do RPC (números podem vir como string/numeric). */
export function normalizeVisitsSummary(raw: any): VisitsDashboardSummary {
    const ct = (v: any): CountTotal => ({ count: Number(v?.count) || 0, total: Number(v?.total) || 0 });
    const stages: Record<string, CountTotal> = {};
    Object.entries(raw?.stages || {}).forEach(([k, v]) => { stages[k] = ct(v); });
    return {
        all: ct(raw?.all),
        stages,
        costsRejected: ct(raw?.costsRejected),
        costsPending: ct(raw?.costsPending),
        costsWaiting: ct(raw?.costsWaiting),
        selection: { count: Number(raw?.selection?.count) || 0 },
        composition: (raw?.composition || []).map((c: any) => ({ label: String(c.label), value: Number(c.value) || 0 })),
        trend: (raw?.trend || []).map((t: any) => ({ day: String(t.day).slice(0, 10), count: Number(t.count) || 0 })),
        units: (raw?.units || []).map((u: any) => ({ label: String(u.label), value: Number(u.value) || 0 })),
        // RPC anterior à migration 20261262 não traz causes → lista vazia.
        causes: (raw?.causes || []).map((c: any) => ({ label: String(c.label), value: Number(c.value) || 0 })),
        appropriationIds: (raw?.appropriationIds || []).map((id: any) => String(id)),
    };
}

export const INSIGHT_COLORS = ['#3b82f6', '#10b981', '#6366f1', '#f59e0b', '#64748b', '#f43f5e', '#ec4899', '#8b5cf6'];

export interface VisitsInsights {
    composition: { label: string; value: number; color: string }[];
    trend: { label: string; value: number }[];
    /** As 5 maiores unidades (cartão resumido). */
    units: { label: string; value: number }[];
    allUnits: { label: string; value: number }[];
    /** Custo por causa da OS, do maior para o menor. */
    causes: { label: string; value: number; color: string }[];
    movements: { label: string; value: number; color: string }[];
    totalComposition: number;
}

/** Dados dos gráficos do painel: composição de custo, tendência por dia, unidades e movimentações de ativos. */
export function computeVisitsInsights(
    summary: Pick<VisitsDashboardSummary, 'composition' | 'trend' | 'units'> & Partial<Pick<VisitsDashboardSummary, 'causes'>>,
    movedAssets: { assetTypeDescription?: string | null }[],
): VisitsInsights {
    const composition = summary.composition.map((c, i) => ({ ...c, color: INSIGHT_COLORS[i % INSIGHT_COLORS.length] }));
    const totalComposition = composition.reduce((acc, c) => acc + c.value, 0);
    const trend = summary.trend.map(t => ({
        label: t.day.split('-').slice(1).reverse().join('/'),
        value: t.count,
    }));

    const movementMap = new Map<string, number>();
    movedAssets.forEach(a => {
        const type = a.assetTypeDescription || 'N/A';
        movementMap.set(type, (movementMap.get(type) || 0) + 1);
    });
    const movements = Array.from(movementMap.entries())
        .map(([label, value], i) => ({ label, value, color: INSIGHT_COLORS[i % INSIGHT_COLORS.length] }))
        .sort((a, b) => b.value - a.value);

    const causes = (summary.causes || []).map((c, i) => ({ ...c, color: INSIGHT_COLORS[i % INSIGHT_COLORS.length] }));

    return { composition, trend, units: summary.units.slice(0, 5), allUnits: summary.units, causes, movements, totalComposition };
}

/** Soma `value_total` das apropriações de serviços, materiais e veículos. */
export function computeFinancialTotals(data: {
    services: { value_total?: number | null }[];
    materials: { value_total?: number | null }[];
    vehicles: { value_total?: number | null }[];
}) {
    const sum = (items: { value_total?: number | null }[]) => items.reduce((acc, i) => acc + (i.value_total || 0), 0);
    return { services: sum(data.services), materials: sum(data.materials), vehicles: sum(data.vehicles) };
}
