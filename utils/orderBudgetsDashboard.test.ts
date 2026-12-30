import type { OrderBudgetOverview } from '../types';
import { daysWaiting, defaultBudgetFilters, filterBudgets, summarizeOverview, waitingLevel } from './orderBudgetsDashboard';

const values = (services: number, materials = 0) => ({ services, materials, vehicles: 0 });
const item = (extra: Partial<OrderBudgetOverview>): OrderBudgetOverview => ({
    id: '1', orderId: '9', companyId: '3', companyDescription: 'Empresa X', description: 'x', number: '', budgetDate: '2026-12-01',
    expiresAt: null, notes: '', status: 'waiting', initial: values(1000), final: null, finalSource: null, decisionComments: '',
    documents: [], orderMask: 'OS-1', orderTypeCode: '', orderTypeSubCode: '', orderObjectCode: '', orderPriorityCode: '', contractId: '7', contractDescription: 'Contrato A', ...extra,
});
const TODAY = '2026-12-22';

describe('período', () => {
    it('padrão vai do início do ano até hoje', () => {
        expect(defaultBudgetFilters(TODAY)).toEqual({ start: '2026-01-01', end: TODAY, contractIds: [] });
    });

    it('dias em análise contam do envio', () => {
        expect(daysWaiting('2026-12-20T10:00:00', TODAY)).toBe(2);
        expect(daysWaiting(undefined, TODAY)).toBe(0);
    });

    it('faixas: até 3 dias, de 4 a 7 e mais de 7', () => {
        expect([0, 3, 4, 7, 8].map(waitingLevel)).toEqual(['recent', 'recent', 'attention', 'attention', 'late']);
    });
});

describe('filtro', () => {
    const list = [
        item({ id: '1', status: 'waiting', submittedAt: '2025-01-01T00:00:00' }),
        item({ id: '2', status: 'approved', final: values(800), decidedAt: '2026-12-10T09:00:00' }),
        item({ id: '3', status: 'approved', final: values(800), decidedAt: '2026-06-10T09:00:00' }),
        item({ id: '4', status: 'rejected', decidedAt: '2026-12-22T23:00:00', contractId: '8' }),
        item({ id: '5', status: 'approved', final: values(800), decidedAt: '2026-12-01T00:00:00', contractId: null }),
        item({ id: '6', status: 'draft' }),
        item({ id: '7', status: 'cancelled', decidedAt: '2026-06-01T09:00:00', cancelledAt: '2026-12-05T09:00:00' }),
    ];
    const ids = (filters: Partial<Parameters<typeof filterBudgets>[1]>) =>
        filterBudgets(list, { start: '2026-12-01', end: TODAY, contractIds: [], ...filters }).map(i => i.id);

    it('período (inclusive) vale para aprovados e cancelados; rascunho, em análise e rejeitado aparecem sempre', () => {
        expect(ids({})).toEqual(['1', '2', '4', '5', '6', '7']);
        expect(ids({ start: '2026-01-01', end: '2026-06-30' })).toEqual(['1', '3', '4', '6']);
    });

    it('contrato vale para todos, inclusive os em análise', () => {
        expect(ids({ contractIds: ['8'] })).toEqual(['4']);
        expect(ids({ contractIds: ['7'] })).toEqual(['1', '2', '6', '7']);
    });
});

describe('resumo', () => {
    it('soma pendências, economia líquida e separa os que ficaram mais caros', () => {
        const summary = summarizeOverview([
            item({ id: '1', status: 'waiting', initial: values(2300), submittedAt: '2026-12-12T08:00:00' }),
            item({ id: '2', status: 'waiting', initial: values(100.1), submittedAt: '2026-12-20T08:00:00' }),
            item({ id: '3', status: 'approved', initial: values(10000), final: values(8500) }),
            item({ id: '4', status: 'approved', initial: values(1000), final: values(1200), companyId: '5', companyDescription: 'Empresa Y', contractId: null, contractDescription: 'Sem contrato' }),
            item({ id: '5', status: 'rejected', initial: values(500) }),
            item({ id: '6', status: 'draft', initial: values(250.5) }),
            item({ id: '7', status: 'cancelled', initial: values(400), final: values(300) }),
        ], TODAY);
        expect(summary.drafts).toEqual({ count: 1, total: 250.5 });
        expect(summary.waiting).toEqual({ count: 2, total: 2400.1, oldestDays: 10, aging: { recent: 1, attention: 0, late: 1 } });
        expect(summary.approved).toMatchObject({
            count: 2, initial: 11000, final: 9700, savings: 1300,
            cheaper: { count: 1, value: 1500 }, pricier: { count: 1, value: 200 },
        });
        expect(summary.approved.savingsPercent).toBeCloseTo(11.818, 2);
        expect(summary.rejected).toEqual({ count: 1, total: 500 });
        expect(summary.cancelled).toEqual({ count: 1, total: 400 });
        expect(summary.byCompany).toEqual([
            { id: '3', name: 'Empresa X', count: 1, initial: 10000, final: 8500, savings: 1500 },
            { id: '5', name: 'Empresa Y', count: 1, initial: 1000, final: 1200, savings: -200 },
        ]);
        expect(summary.byContract.map(g => g.name)).toEqual(['Contrato A', 'Sem contrato']);
    });

    it('sem aprovados não há percentual', () => {
        expect(summarizeOverview([], TODAY).approved.savingsPercent).toBeNull();
    });
});
