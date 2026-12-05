import { aggregateAppropriation } from './aggregateAppropriation';

const linha = (over: object) => ({ code: '123456', description: 'Rolamento 6310', unit: 'pc', amount: 1, value_unit: 55.9, discount: 1.2423, value_total: 69.44, ...over });

describe('aggregateAppropriation', () => {
    it('mantém o código vindo da consulta e soma quantidade e total das linhas iguais', () => {
        const [row, ...rest] = aggregateAppropriation([linha({}), linha({})], 'code', 'description');
        expect(rest).toHaveLength(0);
        expect(row).toMatchObject({ code: '123456', amount: 2, discount: 1.2423 });
        expect(row.value_total).toBeCloseTo(138.88);
    });

    it('fatores que diferem na quarta casa ficam em linhas separadas', () => {
        expect(aggregateAppropriation([linha({}), linha({ discount: 1.2424 })], 'code', 'description')).toHaveLength(2);
    });

    it('sem código mostra N/A; sem fator vale 1; ordena pela descrição', () => {
        const rows = aggregateAppropriation([linha({ description: 'Zinco' }), linha({ code: '', description: 'Anel', discount: null })], 'code', 'description');
        expect(rows.map(r => [r.description, r.code, r.discount])).toEqual([['Anel', 'N/A', 1], ['Zinco', '123456', 1.2423]]);
    });
});
