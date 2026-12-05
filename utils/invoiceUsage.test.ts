import { invoiceUsage } from './invoiceUsage';

const i = (quantity: number, balance: number | undefined, unitPrice = 10) => ({ materialId: '1', quantity, balance, unitPrice });

describe('invoiceUsage', () => {
    it.each([
        [[i(10, 10)], 'Sem uso'],
        [[i(10, 8)], 'Parcialmente usada · 20%'],
        [[i(123, 123, 123.23), i(10, 8, 55.9)], 'Parcialmente usada · <1%'],
        [[i(1000, 1)], 'Parcialmente usada · 99%'],
        [[i(10, 0), i(2, 0)], 'Totalmente usada'],
        [[i(10, 5, 0)], 'Parcialmente usada · 50%'],
    ])('%o → %s', (items, texto) => expect(invoiceUsage('finalized', items)?.label).toBe(texto));

    it('rascunho e cancelada não têm indicação', () => {
        expect(invoiceUsage('draft', [i(10, 0)])).toBeNull();
        expect(invoiceUsage('cancelled', [i(10, 0)])).toBeNull();
    });
});
