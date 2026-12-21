import {
    buildVisitsSnapshotKey,
    saveVisitsDashboardSnapshot,
    takeVisitsDashboardSnapshot,
    VISITS_SNAPSHOT_TTL_MS,
} from './visitsDashboardSnapshot';

const params = {
    userId: '5',
    dateRange: { start: '2026-11-10', end: '2026-11-10' },
    appliedFilters: { systemId: ['2'] },
    searchQuery: '',
    sortOrder: 'desc' as const,
    processingSelected: ['all'],
};
const snapshot = (key: string, savedAt: number) => ({
    key,
    savedAt,
    contractIds: ['7'],
    visits: [{ id: '1' }, { id: '2' }] as any[],
    summary: { all: { count: 2, total: 10 } } as any,
    processingStages: [{ id: 5 }] as any[],
    selectedVisitId: '2',
});

describe('foto da lista de Gestão → Visitas', () => {
    it('chave muda quando qualquer filtro muda', () => {
        const base = buildVisitsSnapshotKey(params);
        expect(buildVisitsSnapshotKey({ ...params })).toBe(base);
        expect(buildVisitsSnapshotKey({ ...params, searchQuery: 'ebap' })).not.toBe(base);
        expect(buildVisitsSnapshotKey({ ...params, sortOrder: 'asc' })).not.toBe(base);
        expect(buildVisitsSnapshotKey({ ...params, dateRange: { start: '2026-11-01', end: '2026-11-10' } })).not.toBe(base);
        expect(buildVisitsSnapshotKey({ ...params, appliedFilters: { systemId: ['3'] } })).not.toBe(base);
        expect(buildVisitsSnapshotKey({ ...params, processingSelected: ['5'] })).not.toBe(base);
        expect(buildVisitsSnapshotKey({ ...params, userId: '6' })).not.toBe(base);
    });

    it('devolve a foto com a mesma chave, uma vez só', () => {
        const key = buildVisitsSnapshotKey(params);
        saveVisitsDashboardSnapshot(snapshot(key, 1000));
        expect(takeVisitsDashboardSnapshot(key, 2000)?.selectedVisitId).toBe('2');
        expect(takeVisitsDashboardSnapshot(key, 2000)).toBeNull();
    });

    it('filtros diferentes descartam a foto', () => {
        const key = buildVisitsSnapshotKey(params);
        saveVisitsDashboardSnapshot(snapshot(key, 1000));
        expect(takeVisitsDashboardSnapshot(buildVisitsSnapshotKey({ ...params, searchQuery: 'x' }), 2000)).toBeNull();
        expect(takeVisitsDashboardSnapshot(key, 2000)).toBeNull();
    });

    it('foto velha é descartada', () => {
        const key = buildVisitsSnapshotKey(params);
        saveVisitsDashboardSnapshot(snapshot(key, 1000));
        expect(takeVisitsDashboardSnapshot(key, 1000 + VISITS_SNAPSHOT_TTL_MS + 1)).toBeNull();
    });

    it('a chave ignora a ordem das propriedades dos filtros', () => {
        const a = buildVisitsSnapshotKey({ ...params, appliedFilters: { a: 1, b: 2 } });
        const b = buildVisitsSnapshotKey({ ...params, appliedFilters: { b: 2, a: 1 } });
        expect(a).toBe(b);
    });

    it('guarda os detalhes abertos de cada card', () => {
        const key = buildVisitsSnapshotKey(params);
        saveVisitsDashboardSnapshot({ ...snapshot(key, 1000), openDetails: { '2': 'vehicles', '5': 'services' } });
        expect(takeVisitsDashboardSnapshot(key, 2000)?.openDetails).toEqual({ '2': 'vehicles', '5': 'services' });
    });
});

