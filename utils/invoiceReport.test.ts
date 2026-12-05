import { filterByMonth, entryTotal } from './invoiceReport';

const n = (issuedAt: string, over: object = {}) => ({ issuedAt, status: 'finalized' as const, isOpening: false, items: [{ materialId: '1', quantity: 2, unitPrice: 10 }], ...over });

describe('invoiceReport', () => {
    it('filtra pelo mês de emissão; sem mês, todas', () => {
        const list = [n('2026-12-04'), n('2026-11-30'), n('2025-12-10')];
        expect(filterByMonth(list, '2026-12')).toEqual([list[0]]);
        expect(filterByMonth(list, '')).toHaveLength(3);
    });

    it('total considera só NF com entrada realizada: sem rascunho, cancelada ou saldo inicial', () => {
        expect(entryTotal([n('2026-12-01'), n('2026-12-01', { status: 'draft' }), n('2026-12-01', { status: 'cancelled' }), n('2026-12-01', { isOpening: true })])).toBe(20);
    });
});
