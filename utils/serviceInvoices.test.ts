import { availableBalance, serviceInvoiceAmount } from './serviceInvoices';

describe('serviceInvoiceAmount', () => {
    it.each([[7.7, 47.49, 365.67], [8, 47.49, 379.92], [1.005, 100, 100.5], [1.005, 1, 1.01], [0, 47.49, 0]])('%p × %p = %p', (q, p, total) => {
        expect(serviceInvoiceAmount(q, p)).toBe(total);
    });
});

describe('availableBalance', () => {
    const invoice = { id: '1', balance: 100 };
    it('soma de volta o que este serviço já abate na mesma NF', () => {
        expect(availableBalance(invoice, '1', 700)).toBe(800);
    });
    it('em outra NF, só o saldo', () => {
        expect(availableBalance(invoice, '2', 700)).toBe(100);
        expect(availableBalance(invoice)).toBe(100);
    });
});
