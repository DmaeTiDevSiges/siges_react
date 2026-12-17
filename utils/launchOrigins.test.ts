import { attachOriginLines, groupOrigins } from './launchOrigins';

const o = (over: object) => ({ ovamId: '4', invoiceNumber: '123456', supplierName: 'Ferramentas', quantity: 1, unitPrice: 55.9, ...over });

describe('groupOrigins', () => {
    it('soma só a quantidade das linhas iguais, uma vez por fornecedor', () => {
        expect(groupOrigins([o({}), o({})])).toEqual([{ supplierName: 'Ferramentas', lines: [{ invoiceNumber: '123456', unitPrice: 55.9, quantity: 2 }] }]);
    });

    it('notas diferentes com o mesmo número (séries distintas) não se misturam', () => {
        const [grupo] = groupOrigins([o({ invoiceId: '1' }), o({ invoiceId: '2' })]);
        expect(grupo.lines.map(l => l.invoiceId)).toEqual(['1', '2']);
    });

    it('nota ou preço diferente fica em linha própria; fornecedor diferente, em grupo próprio', () => {
        const grupos = groupOrigins([o({}), o({ invoiceNumber: '200' }), o({ unitPrice: 60 }), o({ supplierName: 'Sul' }), o({ quantity: 0.2 }), o({ quantity: 0.1 })]);
        expect(grupos.map(g => g.supplierName)).toEqual(['Ferramentas', 'Sul']);
        expect(grupos[0].lines.map(l => [l.invoiceNumber, l.unitPrice, l.quantity])).toEqual([['123456', 55.9, 1.3], ['200', 55.9, 1], ['123456', 60, 1]]);
    });
});

describe('attachOriginLines (relatório de visita)', () => {
    it('uma linha "Fornecedor · NF" por nota; com mais de uma, informa a quantidade de cada', async () => {
        const [a, b, c] = await attachOriginLines([{ id: '4' }, { id: '5' }, { id: '6' }], async () => [
            o({ ovamId: '4' }), o({ ovamId: '4' }),
            o({ ovamId: '5' }), o({ ovamId: '5', invoiceNumber: '200', supplierName: 'Sul', quantity: 3 }),
        ]);
        expect(a.originLines).toEqual(['Ferramentas · NF 123456']);
        expect(b.originLines).toEqual(['Ferramentas · NF 123456 · qtde 1', 'Sul · NF 200 · qtde 3']);
        expect(c.originLines).toEqual([]);
    });

    it('saldo inicial sem fornecedor e falha na leitura não quebram o relatório', async () => {
        const [a] = await attachOriginLines([{ id: '4' }], async () => [o({ supplierName: '', invoiceNumber: 'Saldo inicial' })]);
        expect(a.originLines).toEqual(['Saldo inicial']);
        const [b] = await attachOriginLines([{ id: '4' }], async () => { throw new Error('sem acesso'); });
        expect(b.originLines).toEqual([]);
    });
});
