import type { OrderBudgetOverview } from '../types';
import { daysWaiting, filterBudgets, periodStart, summarizeOverview } from './orderBudgetsDashboard';

const values = (services: number, materials = 0) => ({ services, materials, vehicles: 0 });
const item = (extra: Partial<OrderBudgetOverview>): OrderBudgetOverview => ({
    id: '1', orderId: '9', companyId: '3', companyDescription: 'Empresa X', description: 'x', number: '', budgetDate: '2026-12-01',
    expiresAt: null, notes: '', status: 'waiting', initial: values(1000), final: null, finalSource: null, decisionComments: '',
    documents: [], orderMask: 'OS-1', contractId: '7', contractDescription: 'Contrato A', ...extra,
});
const TODAY = '2026-12-22';

describe('período', () => {
    it('calcula o início', () => {
        expect(periodStart('all', TODAY)).toBeNull();
        expect(periodStart('year', TODAY)).toBe('2026-01-01');
        expect(periodStart('30d', TODAY)).toBe('2026-11-23');
        expect(periodStart('90d', TODAY)).toBe('2026-09-24');
    });

    it('dias em análise contam do envio', () => {
        expect(daysWaiting('2026-12-20T10:00:00', TODAY)).toBe(2);
        expect(daysWaiting(undefined, TODAY)).toBe(0);
    });
});

describe('filtro', () => {
    const list = [
        item({ id: '1', status: 'waiting', submittedAt: '2025-01-01T00:00:00' }),
        item({ id: '2', status: 'approved', final: values(800), decidedAt: '2026-12-10T09:00:00' }),
        item({ id: '3', status: 'approved', final: values(800), decidedAt: '2026-06-10T09:00:00' }),
        item({ id: '4', status: 'rejected', decidedAt: '2026-12-15T09:00:00', contractId: '8', companyId: '5' }),
    ];
    const ids = (filters: Parameters<typeof filterBudgets>[1]) => filterBudgets(list, filters, TODAY).map(i => i.id);

    it('período vale só para os decididos; em análise aparece sempre', () => {
        expect(ids({ period: '30d', contractId: '', companyId: '' })).toEqual(['1', '2', '4']);
        expect(ids({ period: 'all', contractId: '', companyId: '' })).toEqual(['1', '2', '3', '4']);
    });

    it('contrato e empresa valem para todos', () => {
        expect(ids({ period: 'all', contractId: '8', companyId: '' })).toEqual(['4']);
        expect(ids({ period: 'all', contractId: '', companyId: '3' })).toEqual(['1', '2', '3']);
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
        ], TODAY);
        expect(summary.waiting).toEqual({ count: 2, total: 2400.1, oldestDays: 10 });
        expect(summary.approved).toMatchObject({
            count: 2, initial: 11000, final: 9700, savings: 1300,
            cheaper: { count: 1, value: 1500 }, pricier: { count: 1, value: 200 },
        });
        expect(summary.approved.savingsPercent).toBeCloseTo(11.818, 2);
        expect(summary.rejected).toEqual({ count: 1, total: 500 });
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
