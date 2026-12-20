import { buildInsightFilterIds, computeStageAging, getStageEnteredAt, toggleFilterIds } from './visitsStageAging';

const now = new Date('2026-12-20T12:00:00-03:00');
const counts = (rows: any[]) => Object.fromEntries(computeStageAging(rows, now).map(b => [b.id, b.count]));

describe('visitsStageAging', () => {
    it('usa a data da etapa atual, não as anteriores', () => {
        const dates = { ov_started_at: 's', ov_ended_at: 'e', ov_reported_at: 'r', ov_revised_at: 'v', ov_disapproved_at: 'd', ov_approved_at: 'a', ov_costs_waiting_at: 'cw', ov_costs_approved_at: 'ca', ov_costs_rejected_at: 'cr' };
        const at = (ov_processing_id: number, ov_costs_status: string | null = null) => getStageEnteredAt({ ...dates, ov_processing_id, ov_costs_status });
        expect([1, 2, 3, 4].map(p => at(p))).toEqual(['e', 'r', 'v', 'd']);
        expect([null, 'pending', 'waiting', 'rejected', 'approved'].map(c => at(5, c))).toEqual(['a', 'a', 'cw', 'cr', 'ca']);
        expect(getStageEnteredAt({ ov_processing_id: 1, ov_started_at: 's' })).toBe('s');
    });

    it('nome do card vira id do filtro; nome repetido leva todos os ids; sem id fica de fora', () => {
        const ids = buildInsightFilterIds([
            { o_plan_id: 1, o_plan_description: 'Preventiva', o_unit_id: 9, o_unit_description: 'EBAP 08' },
            { o_plan_id: 2, o_plan_description: 'Preventiva', o_unit_id: 9, o_unit_description: 'EBAP 08' },
            { o_plan_id: null, o_plan_description: null },
        ]);
        expect([...ids.orderPlanId]).toEqual([['Preventiva', ['1', '2']]]);
        expect([...ids.unitId]).toEqual([['EBAP 08', ['9']]]);
        expect(ids.causeReasonId.size).toBe(0);
    });

    it('toggleFilterIds marca e desmarca sem mexer nos demais', () => {
        expect(toggleFilterIds(undefined, ['1', '2'])).toEqual(['1', '2']);
        expect(toggleFilterIds(['1', '5'], ['1', '2'])).toEqual(['1', '5', '2']);
        expect(toggleFilterIds(['1', '2', '5'], ['1', '2'])).toEqual(['5']);
    });

    it('limites das faixas em dias de calendário', () => {
        const row = (day: string) => ({ ov_processing_id: 3, ov_revised_at: `2026-12-${day}T23:50:00` });
        expect(counts(['20', '17', '16', '13', '12', '05', '04'].map(row))).toEqual({ d0_3: 2, d4_7: 2, d8_15: 2, d16: 1 });
    });

    it('ignora arquivadas, soma valores e separa as sem data', () => {
        const result = computeStageAging([
            { ov_processing_id: 5, ov_is_filed: true, ov_approved_at: '2026-12-01T08:00:00', ov_total_value: 999 },
            { id: 8, ov_processing_id: 2, ov_reported_at: '2026-12-19T08:00:00', ov_total_value: '10.5', ov_services_value: '10.5' },
            { id: 3, ov_processing_id: 2, ov_reported_at: '2026-12-18T08:00:00', ov_total_value: 4.5, ov_vehicles_value: 4.5 },
            { ov_processing_id: 3, ov_revised_at: null, ov_total_value: 7 },
        ], now);
        expect(result[0]).toMatchObject({ count: 2, total: 15, ids: ['8', '3'], services: 10.5, materials: 0, vehicles: 4.5 });
        expect(result[4]).toMatchObject({ id: 'unknown', count: 1, total: 7 });
    });
});
