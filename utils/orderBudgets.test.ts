import type { OrderBudget, OrderBudgetFields, OrderBudgetValues } from '../types';
import {
    hasPendingFinalNotice,
    budgetDifference, budgetTotal, formatDifference, summarizeBudgets, validateBudgetFields, validateBudgetFile, valuesChanged,
} from './orderBudgets';

const MB = 1024 * 1024;
const values = (services = 0, materials = 0, vehicles = 0): OrderBudgetValues => ({ services, materials, vehicles });
const plain = (text: string) => text.replace(/\s/g, ' ');

describe('cálculo', () => {
    it('diferença em valor e percentual sobre o inicial', () => {
        expect(budgetDifference(10000, 8500)).toEqual({ value: -1500, percent: -15 });
        expect(budgetDifference(1000, 1250)).toEqual({ value: 250, percent: 25 });
    });
    it('inicial zero não tem percentual', () => {
        expect(budgetDifference(0, 200)).toEqual({ value: 200, percent: null });
    });
    it('total sem resíduo de ponto flutuante', () => {
        expect(budgetTotal(values(0.1, 0.2))).toBe(0.3);
    });
    it('compara categorias em centavos', () => {
        expect(valuesChanged(values(0.1 + 0.2), values(0.3))).toBe(false);
        expect(valuesChanged(values(1, 2), values(2, 1))).toBe(true);
    });
    it('resumo da OS soma só os aprovados e separa os em análise', () => {
        const budget = (status: OrderBudget['status'], initial: number, final?: number) =>
            ({ status, initial: values(initial), final: final === undefined ? null : values(final) }) as OrderBudget;
        expect(summarizeBudgets([
            budget('approved', 10000, 8500), budget('approved', 2000, 2300), budget('waiting', 2300),
            budget('draft', 999), budget('rejected', 777),
        ])).toEqual({ approved: { count: 2, initial: 12000, final: 10800 }, waiting: { count: 1, total: 2300 } });
    });
    it('formata a diferença', () => {
        expect(plain(formatDifference({ value: -1500, percent: -15 }))).toBe('(-15,0%) -R$ 1.500,00');
        expect(plain(formatDifference({ value: 250, percent: 25 }))).toBe('(+25,0%) +R$ 250,00');
        expect(plain(formatDifference({ value: 0, percent: 0 }))).toBe('(0,0%) R$ 0,00');
        expect(plain(formatDifference({ value: 200, percent: null }))).toBe('+R$ 200,00');
    });
});

describe('validateBudgetFile', () => {
    it.each(['a.PDF', 'a.jpg', 'a.jpeg', 'a.png', 'a.doc', 'a.docx', 'a.xls', 'a.xlsx'])('aceita %s', name => {
        expect(validateBudgetFile({ name, size: 10 }, 25 * MB)).toBeNull();
    });
    it('recusa outros formatos, arquivo vazio e acima do limite', () => {
        expect(validateBudgetFile({ name: 'a.html', size: 10 }, null)).toBe('Envie PDF, imagem (JPG ou PNG), Word ou Excel.');
        expect(validateBudgetFile({ name: 'a.pdf', size: 0 }, null)).toBe('O arquivo está vazio.');
        expect(validateBudgetFile({ name: 'a.pdf', size: 30 * MB }, 25 * MB)).toBe('O arquivo tem 30,0 MB; o limite é 25,0 MB.');
    });
});

describe('validateBudgetFields', () => {
    const fields = (extra: Partial<OrderBudgetFields> = {}): OrderBudgetFields =>
        ({ description: 'Bomba', number: '', budgetDate: '2026-12-17', expiresAt: null, notes: '', initial: values(), ...extra });
    it('rascunho pode ter total zero', () => expect(validateBudgetFields(fields())).toBeNull());
    it('exige descrição e data', () => {
        expect(validateBudgetFields(fields({ description: '  ' }))).toBe('Preencha a descrição e a data.');
        expect(validateBudgetFields(fields({ budgetDate: '' }))).toBe('Preencha a descrição e a data.');
    });
    it('validade não pode ser anterior à data', () => {
        expect(validateBudgetFields(fields({ expiresAt: '2026-12-16' }))).toBe('A validade não pode ser anterior à data.');
        expect(validateBudgetFields(fields({ expiresAt: '2026-12-17' }))).toBeNull();
    });
});

describe('aviso do orçamento final', () => {
    it('pendente só em análise, com alteração depois do último aviso', () => {
        expect(hasPendingFinalNotice({ status: 'waiting', finalProposedAt: '2026-12-22T10:00:00' })).toBe(true);
        expect(hasPendingFinalNotice({ status: 'waiting', finalProposedAt: '2026-12-22T10:00:00', finalNotifiedAt: '2026-12-22T11:00:00' })).toBe(false);
        expect(hasPendingFinalNotice({ status: 'waiting', finalProposedAt: '2026-12-22T12:00:00', finalNotifiedAt: '2026-12-22T11:00:00' })).toBe(true);
        expect(hasPendingFinalNotice({ status: 'waiting' })).toBe(false);
        expect(hasPendingFinalNotice({ status: 'approved', finalProposedAt: '2026-12-22T10:00:00' })).toBe(false);
    });
});
