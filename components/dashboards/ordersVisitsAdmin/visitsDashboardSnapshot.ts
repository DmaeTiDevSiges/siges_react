/**
 * "Foto" da lista de Gestão → Visitas, guardada ao abrir uma visita pelo card.
 * Na volta, com os mesmos filtros, a tela reaparece na hora com a lista que
 * estava carregada e rola até o card aberto; a atualização vem em segundo plano.
 * Fica só na memória do app (some ao recarregar a página) e vale uma vez.
 */
import type { VisitsDashboardSummary } from '../../../utils/visitsDashboardSummary';

export const VISITS_SNAPSHOT_TTL_MS = 30 * 60 * 1000;

export interface VisitsSnapshotKeyParams {
    userId: string;
    dateRange: { start: string; end: string };
    appliedFilters: Record<string, unknown>;
    searchQuery: string;
    sortOrder: 'asc' | 'desc';
    processingSelected: string[];
}

export interface VisitsDashboardSnapshot<TVisit = unknown, TStage = unknown> {
    key: string;
    savedAt: number;
    contractIds: string[];
    visits: TVisit[];
    summary: VisitsDashboardSummary;
    processingStages: TStage[];
    selectedVisitId: string;
    /** Detalhes de custos abertos em cada card (id da visita → Serviços, Materiais ou Transp.). */
    openDetails?: Record<string, 'services' | 'vehicles' | 'materials'>;
}

/** JSON com as chaves dos objetos em ordem: a mesma seleção gera a mesma chave. */
const stableStringify = (value: unknown): string => {
    if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
    if (value && typeof value === 'object') {
        const entries = Object.keys(value as Record<string, unknown>)
            .sort()
            .map(k => `${JSON.stringify(k)}:${stableStringify((value as Record<string, unknown>)[k])}`);
        return `{${entries.join(',')}}`;
    }
    return JSON.stringify(value ?? null);
};

export const buildVisitsSnapshotKey = (params: VisitsSnapshotKeyParams): string => stableStringify(params);

let stored: VisitsDashboardSnapshot | null = null;

export const saveVisitsDashboardSnapshot = (snapshot: VisitsDashboardSnapshot): void => {
    stored = snapshot;
};

/** Devolve a foto se for dos mesmos filtros e recente; em qualquer caso, descarta. */
export const takeVisitsDashboardSnapshot = <TVisit = unknown, TStage = unknown>(
    key: string,
    now: number = Date.now(),
): VisitsDashboardSnapshot<TVisit, TStage> | null => {
    const snapshot = stored;
    stored = null;
    if (!snapshot || snapshot.key !== key || now - snapshot.savedAt > VISITS_SNAPSHOT_TTL_MS) return null;
    return snapshot as VisitsDashboardSnapshot<TVisit, TStage>;
};
