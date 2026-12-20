import { withArchivedStage, computeVisitsSummary, matchesProcessingSelection, toProcessingSelection, normalizeVisitsSummary, VisitsSummaryRow } from './visitsDashboardSummary';

const rows: VisitsSummaryRow[] = [
    { id: '1', ovProcessingId: 1, ovCostsStatus: null, totalValue: 100, planLabel: 'Preventiva', unitLabel: 'EBAP 01', ovStartedAt: '2026-11-02T08:00:00' },
    { id: '2', ovProcessingId: 5, ovCostsStatus: 'approved', totalValue: 200, planLabel: 'Corretiva', unitLabel: 'EBAP 01', ovStartedAt: '2026-11-02T09:00:00' },
    { id: '3', ovProcessingId: 5, ovCostsStatus: 'pending', totalValue: 50, planLabel: '', unitLabel: null, ovStartedAt: '2026-11-03T09:00:00' },
    { id: '4', ovProcessingId: 5, ovCostsStatus: 'rejected', totalValue: 30, planLabel: 'Corretiva', unitLabel: 'ETA', ovStartedAt: null },
    { id: '5', ovProcessingId: 5, ovCostsStatus: null, totalValue: null, planLabel: 'Corretiva', unitLabel: 'ETA', ovStartedAt: '2026-11-04T09:00:00' },
];

describe('visitsDashboardSummary', () => {
    it('toProcessingSelection: "all" ou todas as etapas marcadas = sem filtro', () => {
        const all = ['all', '1', '5', 'costs-rejected', 'costs-pending'];
        expect(toProcessingSelection(['all'], all)).toEqual({ isAll: true, selection: [] });
        expect(toProcessingSelection(all, all).isAll).toBe(true);
        expect(toProcessingSelection(['1', 'costs-pending'], all)).toEqual({ isAll: false, selection: ['1', 'costs-pending'] });
    });

    it('seleção: custos pendentes/rejeitados valem só para a etapa 5', () => {
        const sel = { isAll: false, selection: ['costs-pending'] };
        expect(matchesProcessingSelection({ ovProcessingId: 5, ovCostsStatus: null }, sel)).toBe(true);
        expect(matchesProcessingSelection({ ovProcessingId: 5, ovCostsStatus: 'waiting' }, sel)).toBe(false);
        expect(matchesProcessingSelection({ ovProcessingId: 5, ovCostsStatus: 'approved' }, sel)).toBe(false);
        expect(matchesProcessingSelection({ ovProcessingId: 1, ovCostsStatus: null }, sel)).toBe(false);
    });

    it('etapa 5: conta todas, mas soma só custos aprovados', () => {
        const s = computeVisitsSummary(rows, { isAll: true, selection: [] });
        expect(s.stages['5']).toEqual({ count: 4, total: 200 });
        expect(s.stages['1']).toEqual({ count: 1, total: 100 });
        expect(s.all).toEqual({ count: 5, total: 380 });
        expect(s.costsPending).toEqual({ count: 2, total: 50 });
        expect(s.costsRejected).toEqual({ count: 1, total: 30 });
    });

    it('apropriação: etapa 5 marcada usa só custos aprovados', () => {
        expect(computeVisitsSummary(rows, { isAll: false, selection: ['5'] }).appropriationIds).toEqual(['2']);
        expect(computeVisitsSummary(rows, { isAll: false, selection: ['costs-pending'] }).appropriationIds).toEqual(['3', '5']);
        expect(computeVisitsSummary(rows, { isAll: true, selection: [] }).appropriationIds).toEqual(['1', '2', '3', '4', '5']);
    });

    it('custos em análise: só waiting, separado de pendentes', () => {
        const r = [...rows,
            { id: '6', ovProcessingId: 5, ovCostsStatus: 'waiting', totalValue: 70 },
            { id: '7', ovProcessingId: 5, ovCostsStatus: 'waiting', isFiled: true, totalValue: 5 },
        ];
        const only = computeVisitsSummary(r, { isAll: false, selection: ['costs-waiting'] });
        expect(only.costsWaiting).toEqual({ count: 1, total: 70 });
        expect(only.costsPending).toEqual({ count: 2, total: 50 });
        expect(only.appropriationIds).toEqual(['6']);
        expect(only.selection.count).toBe(1);
        const both = computeVisitsSummary(r, { isAll: false, selection: ['costs-pending', 'costs-waiting'] });
        expect(both.appropriationIds).toEqual(['3', '5', '6']);
    });

    it('causas: agrupa o total por causa ("Sem Causa" quando vazia), do maior para o menor', () => {
        const s = computeVisitsSummary([
            { id: '1', ovProcessingId: 1, totalValue: 100, causeLabel: 'Desgaste' },
            { id: '2', ovProcessingId: 1, totalValue: 300, causeLabel: 'Queda de energia' },
            { id: '3', ovProcessingId: 1, totalValue: 50, causeLabel: 'Desgaste' },
            { id: '4', ovProcessingId: 1, totalValue: 20, causeLabel: null },
        ], { isAll: true, selection: [] });
        expect(s.causes).toEqual([
            { label: 'Queda de energia', value: 300 },
            { label: 'Desgaste', value: 150 },
            { label: 'Sem Causa', value: 20 },
        ]);
    });

    it('RPC sem causes vira lista vazia; valores numéricos são convertidos', () => {
        expect(normalizeVisitsSummary({}).causes).toEqual([]);
        expect(normalizeVisitsSummary({ causes: [{ label: 'X', value: '12.5' }] }).causes).toEqual([{ label: 'X', value: 12.5 }]);
    });

    it('RPC antigo sem costsWaiting vira zero', () => {
        expect(normalizeVisitsSummary({}).costsWaiting).toEqual({ count: 0, total: 0 });
    });

    it('gráficos: plano vazio = "Sem Plano", unidade nula = "Sem Unidade", tendência por dia', () => {
        const s = computeVisitsSummary(rows, { isAll: true, selection: [] });
        expect(s.composition.find(c => c.label === 'Sem Plano')?.value).toBe(50);
        expect(s.units.find(u => u.label === 'Sem Unidade')?.value).toBe(50);
        expect(s.trend).toEqual([
            { day: '2026-11-02', count: 2 },
            { day: '2026-11-03', count: 1 },
            { day: '2026-11-04', count: 1 },
        ]);
    });

    it('normaliza o JSON do RPC (numeric como string)', () => {
        const n = normalizeVisitsSummary({ all: { count: '2', total: '10.5' }, stages: { '5': { count: 1, total: '3' } }, appropriationIds: [7, 8] });
        expect(n.all).toEqual({ count: 2, total: 10.5 });
        expect(n.stages['5']).toEqual({ count: 1, total: 3 });
        expect(n.appropriationIds).toEqual(['7', '8']);
    });
});

import { computeFinancialTotals, computeVisitsInsights, INSIGHT_COLORS } from './visitsDashboardSummary';

describe('computeVisitsInsights', () => {
    const summary = {
        composition: [{ label: 'Serviços', value: 60 }, { label: 'Materiais', value: 40 }],
        trend: [{ day: '2026-11-03', count: 2 }, { day: '2026-11-04', count: 5 }],
        units: [1, 2, 3, 4].map(n => ({ label: `U${n}`, value: n })),
    };

    it('atribui cores em rodízio e soma a composição', () => {
        const r = computeVisitsInsights(summary, []);
        expect(r.composition.map(c => c.color)).toEqual([INSIGHT_COLORS[0], INSIGHT_COLORS[1]]);
        expect(r.totalComposition).toBe(100);
    });

    it('rótulo da tendência vira dia/mês', () => {
        expect(computeVisitsInsights(summary, []).trend).toEqual([{ label: '03/11', value: 2 }, { label: '04/11', value: 5 }]);
    });

    it('units traz só as 5 primeiras; allUnits todas', () => {
        const units = ['U1', 'U2', 'U3', 'U4', 'U5', 'U6'].map(label => ({ label, value: 1 }));
        const r = computeVisitsInsights({ ...summary, units }, []);
        expect(r.units.map(u => u.label)).toEqual(['U1', 'U2', 'U3', 'U4', 'U5']);
        expect(r.allUnits).toHaveLength(6);
    });

    it('movimentações agrupam por tipo (N/A sem tipo) e ordenam do maior para o menor', () => {
        const r = computeVisitsInsights(summary, [
            { assetTypeDescription: 'Bomba' }, { assetTypeDescription: 'Motor' }, { assetTypeDescription: 'Motor' }, {}, { assetTypeDescription: null },
        ]);
        expect(r.movements.map(m => [m.label, m.value])).toEqual([['Motor', 2], ['N/A', 2], ['Bomba', 1]].sort((a, b) => (b[1] as number) - (a[1] as number)));
        expect(r.movements.every(m => typeof m.color === 'string')).toBe(true);
    });
});

describe('computeFinancialTotals', () => {
    it('soma value_total por grupo, ignorando vazios', () => {
        expect(computeFinancialTotals({
            services: [{ value_total: 10 }, { value_total: null }, {}],
            materials: [{ value_total: 5.5 }],
            vehicles: [],
        })).toEqual({ services: 10, materials: 5.5, vehicles: 0 });
    });
});

describe('Arquivada = processamento 5 + is_filed', () => {
    const rows = [
        { id: '1', ovProcessingId: 5, isFiled: true, ovCostsStatus: 'pending', totalValue: 10 },
        { id: '2', ovProcessingId: 5, isFiled: false, ovCostsStatus: 'approved', totalValue: 20 },
        { id: '3', ovProcessingId: 2, isFiled: true, ovCostsStatus: null, totalValue: 30 },
    ];

    it('conta a arquivada na etapa 6 e fora de Aprovada e dos cards de custos', () => {
        const s = computeVisitsSummary(rows, { isAll: true, selection: [] });
        expect(s.stages['6'].count).toBe(1);
        expect(s.stages['5'].count).toBe(1);
        expect(s.stages['2'].count).toBe(1);
        expect(s.costsPending.count).toBe(0);
    });

    it('filtra a lista pela mesma regra', () => {
        const pick = (v: string) => rows.filter(r => matchesProcessingSelection(r, { isAll: false, selection: [v] })).map(r => r.id);
        expect(pick('6')).toEqual(['1']);
        expect(pick('5')).toEqual(['2']);
        expect(pick('costs-pending')).toEqual([]);
    });

    it('garante o card Arquivada mesmo sem a linha 6 na configuração', () => {
        expect(withArchivedStage([{ id: 5 }]).map(s => s.id)).toEqual([5, 6]);
        const configured = [{ id: 5 }, { id: 6 }];
        expect(withArchivedStage(configured)).toBe(configured);
        expect(withArchivedStage([])).toEqual([]);
    });
});
