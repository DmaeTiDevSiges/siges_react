import { isBudgetFile } from './core';

describe('isBudgetFile', () => {
    it('anexos de orçamento, inclusive na lixeira', () => {
        expect(isBudgetFile('companies/1/orders/8/budgets/2/orc.pdf')).toBe(true);
        expect(isBudgetFile('trash/companies/1/orders/8/budgets/2/orc.pdf')).toBe(true);
    });

    it('nada fora da pasta do orçamento', () => {
        expect(isBudgetFile('companies/1/orders/8/foto.webp')).toBe(false);
        expect(isBudgetFile('companies/1/orders/8/budgets/orc.pdf')).toBe(false);
        expect(isBudgetFile('companies/1/orders/8/budgets/2/sub/orc.pdf')).toBe(false);
        expect(isBudgetFile('companies/1/units/4/documents/contrato.pdf')).toBe(false);
        expect(isBudgetFile('x/companies/1/orders/8/budgets/2/orc.pdf')).toBe(false);
        expect(isBudgetFile('trash/_relatorios/companies/1/orders/8/budgets/2/a.json')).toBe(false);
    });
});
