import { groupOrigins } from './launchOrigins';

const o = (over: object) => ({ ovamId: '4', invoiceNumber: '123456', supplierName: 'Ferramentas', quantity: 1, unitPrice: 55.9, ...over });

describe('groupOrigins', () => {
    it('soma só a quantidade das linhas iguais, uma vez por fornecedor', () => {
        expect(groupOrigins([o({}), o({})])).toEqual([{ supplierName: 'Ferramentas', lines: [{ invoiceNumber: '123456', unitPrice: 55.9, quantity: 2 }] }]);
    });

    it('nota ou preço diferente fica em linha própria; fornecedor diferente, em grupo próprio', () => {
        const grupos = groupOrigins([o({}), o({ invoiceNumber: '200' }), o({ unitPrice: 60 }), o({ supplierName: 'Sul' }), o({ quantity: 0.2 }), o({ quantity: 0.1 })]);
        expect(grupos.map(g => g.supplierName)).toEqual(['Ferramentas', 'Sul']);
        expect(grupos[0].lines.map(l => [l.invoiceNumber, l.unitPrice, l.quantity])).toEqual([['123456', 55.9, 1.3], ['200', 55.9, 1], ['123456', 60, 1]]);
    });
});
