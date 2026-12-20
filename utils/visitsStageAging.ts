import { getBrazilDateInputValue } from './formatters';

/** Colunas de v_orders_visits usadas no cálculo do tempo parado. */
export const STAGE_AGING_COLUMNS = 'id, ov_processing_id, ov_is_filed, ov_costs_status, ov_total_value, ov_services_value, ov_materials_value, ov_vehicles_value, ov_started_at, ov_ended_at, ov_reported_at, ov_revised_at, ov_disapproved_at, ov_approved_at, ov_costs_waiting_at, ov_costs_approved_at, ov_costs_rejected_at, o_plan_id, o_plan_description, o_unit_id, o_unit_description, o_cause_reason_id, o_cause_reason_description';

export interface StageAgingRow {
    id?: number | string;
    ov_processing_id?: number | null;
    ov_is_filed?: boolean | null;
    ov_costs_status?: string | null;
    ov_total_value?: number | string | null;
    ov_services_value?: number | string | null;
    ov_materials_value?: number | string | null;
    ov_vehicles_value?: number | string | null;
    ov_started_at?: string | null;
    ov_ended_at?: string | null;
    ov_reported_at?: string | null;
    ov_revised_at?: string | null;
    ov_disapproved_at?: string | null;
    ov_approved_at?: string | null;
    ov_costs_waiting_at?: string | null;
    ov_costs_approved_at?: string | null;
    ov_costs_rejected_at?: string | null;
    o_plan_id?: number | string | null;
    o_plan_description?: string | null;
    o_unit_id?: number | string | null;
    o_unit_description?: string | null;
    o_cause_reason_id?: number | string | null;
    o_cause_reason_description?: string | null;
}

/** Filtros da tela que os itens dos cards de gráfico podem preencher. */
export type InsightFilterField = 'orderPlanId' | 'unitId' | 'causeReasonId';
export type InsightFilterIds = Record<InsightFilterField, Map<string, string[]>>;

/**
 * Nome mostrado no card → ids do filtro. O resumo do banco agrupa por nome, então
 * um nome repetido leva todos os seus ids; "Sem Plano" e afins não têm id e ficam de fora.
 */
export function buildInsightFilterIds(rows: StageAgingRow[]): InsightFilterIds {
    const result: InsightFilterIds = { orderPlanId: new Map(), unitId: new Map(), causeReasonId: new Map() };
    const add = (field: InsightFilterField, label?: string | null, id?: number | string | null) => {
        if (!label || id == null) return;
        const ids = result[field].get(label) ?? [];
        if (!ids.includes(String(id))) result[field].set(label, [...ids, String(id)]);
    };
    rows.forEach(r => {
        add('orderPlanId', r.o_plan_description, r.o_plan_id);
        add('unitId', r.o_unit_description, r.o_unit_id);
        add('causeReasonId', r.o_cause_reason_description, r.o_cause_reason_id);
    });
    return result;
}

/** Liga/desliga os ids no filtro: se todos já estão marcados, saem; senão, entram. */
export function toggleFilterIds(current: string | string[] | undefined | null, ids: string[]): string[] {
    const selected = (Array.isArray(current) ? current : current ? [current] : []).map(String);
    return ids.every(id => selected.includes(id))
        ? selected.filter(id => !ids.includes(id))
        : [...new Set([...selected, ...ids])];
}

export interface StageAgingBucket {
    id: 'd0_3' | 'd4_7' | 'd8_15' | 'd16' | 'unknown';
    label: string;
    count: number;
    total: number;
    /** Visitas da faixa, na ordem recebida. */
    ids: string[];
    services: number;
    materials: number;
    vehicles: number;
}

/** Arquivada encerrou o fluxo: não está parada em etapa nenhuma. */
const isArchived = (row: StageAgingRow) => row.ov_processing_id === 6 || (row.ov_processing_id === 5 && !!row.ov_is_filed);

/** Data em que a visita entrou na etapa atual (null = não registrada). */
export function getStageEnteredAt(row: StageAgingRow): string | null {
    switch (row.ov_processing_id) {
        // Rascunho: conta do fim da visita; em andamento, do início.
        case 1: return row.ov_ended_at || row.ov_started_at || null;
        case 2: return row.ov_reported_at || null;
        case 3: return row.ov_revised_at || null;
        case 4: return row.ov_disapproved_at || null;
        case 5:
            if (row.ov_costs_status === 'approved') return row.ov_costs_approved_at || null;
            if (row.ov_costs_status === 'waiting') return row.ov_costs_waiting_at || null;
            if (row.ov_costs_status === 'rejected') return row.ov_costs_rejected_at || null;
            return row.ov_approved_at || null;
        default: return null;
    }
}

const emptyBucket = (id: StageAgingBucket['id'], label: string): StageAgingBucket =>
    ({ id, label, count: 0, total: 0, ids: [], services: 0, materials: 0, vehicles: 0 });

const dayNumber = (value: string | Date) => Date.parse(`${getBrazilDateInputValue(value)}T00:00:00Z`) / 86_400_000;

/** Agrupa as visitas por dias corridos (calendário de São Paulo) na etapa atual. */
export function computeStageAging(rows: StageAgingRow[], now: Date = new Date()): StageAgingBucket[] {
    const buckets: StageAgingBucket[] = [
        emptyBucket('d0_3', '0 a 3 dias'),
        emptyBucket('d4_7', '4 a 7 dias'),
        emptyBucket('d8_15', '8 a 15 dias'),
        emptyBucket('d16', 'Mais de 15 dias'),
    ];
    const unknown = emptyBucket('unknown', 'Sem data registrada');
    const today = dayNumber(now);

    rows.forEach(row => {
        if (isArchived(row)) return;
        const enteredAt = getStageEnteredAt(row);
        const days = enteredAt ? today - dayNumber(enteredAt) : null;
        const bucket = days === null ? unknown : buckets[days <= 3 ? 0 : days <= 7 ? 1 : days <= 15 ? 2 : 3];
        bucket.count += 1;
        bucket.total += Number(row.ov_total_value) || 0;
        bucket.services += Number(row.ov_services_value) || 0;
        bucket.materials += Number(row.ov_materials_value) || 0;
        bucket.vehicles += Number(row.ov_vehicles_value) || 0;
        if (row.id != null) bucket.ids.push(String(row.id));
    });

    return unknown.count > 0 ? [...buckets, unknown] : buckets;
}
