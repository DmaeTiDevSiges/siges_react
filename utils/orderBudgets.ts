import type { OrderBudget, OrderBudgetFields, OrderBudgetValues } from '../types';
import { formatCurrency } from './formatters';
import { formatFileSize } from './unitDocuments';

/**
 * Regras dos orçamentos da OS. As contas são feitas em centavos para não
 * acusar diferença por resíduo de ponto flutuante.
 * Spec: docs/superpowers/specs/2026-12-17-orcamentos-os-design.md
 */

export const BUDGET_FILE_ACCEPT = '.pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx';
const FILE_PATTERN = /\.(pdf|jpe?g|png|docx?|xlsx?)$/i;

const cents = (value: number): number => Math.round((value || 0) * 100);
const totalCents = (v: OrderBudgetValues): number => cents(v.services) + cents(v.materials) + cents(v.vehicles);

export const budgetTotal = (v: OrderBudgetValues): number => totalCents(v) / 100;

export interface BudgetDifference {
    value: number;
    /** Sobre o inicial; `null` quando o inicial é zero. */
    percent: number | null;
}

export const budgetDifference = (initial: number, final: number): BudgetDifference => {
    const diff = cents(final) - cents(initial);
    return { value: diff / 100, percent: cents(initial) ? (diff / cents(initial)) * 100 : null };
};

/** Orçamento final incluído/alterado em análise e ainda não avisado aos gestores. */
export const hasPendingFinalNotice = (budget: Pick<OrderBudget, 'status' | 'finalProposedAt' | 'finalNotifiedAt'>): boolean =>
    budget.status === 'waiting' && !!budget.finalProposedAt
    && (!budget.finalNotifiedAt || budget.finalNotifiedAt < budget.finalProposedAt);

/** Rejeitado só volta para análise depois que o orçamento final foi editado (o banco confere o mesmo). */
export const canResubmitBudget = (budget: Pick<OrderBudget, 'status' | 'finalProposedAt' | 'decidedAt'>): boolean =>
    budget.status === 'rejected' && !!budget.finalProposedAt && !!budget.decidedAt
    && budget.finalProposedAt > budget.decidedAt;

export const valuesChanged = (a: OrderBudgetValues, b: OrderBudgetValues): boolean =>
    cents(a.services) !== cents(b.services)
    || cents(a.materials) !== cents(b.materials)
    || cents(a.vehicles) !== cents(b.vehicles);

/** Só os aprovados entram na comparação; os em análise são somados à parte. */
export const summarizeBudgets = (list: OrderBudget[]) => {
    const approved = list.filter(b => b.status === 'approved');
    const waiting = list.filter(b => b.status === 'waiting');
    const sum = (values: (OrderBudgetValues | null)[]) =>
        values.reduce((total, v) => total + (v ? totalCents(v) : 0), 0) / 100;
    return {
        approved: { count: approved.length, initial: sum(approved.map(b => b.initial)), final: sum(approved.map(b => b.final)) },
        waiting: { count: waiting.length, total: sum(waiting.map(b => b.initial)) },
    };
};

const sign = (value: number): string => (value > 0 ? '+' : value < 0 ? '-' : '');

export const formatDifference = ({ value, percent }: BudgetDifference): string => {
    const amount = `${sign(value)}${formatCurrency(Math.abs(value))}`;
    if (percent === null) return amount;
    // Percentual primeiro: é o que se lê de relance.
    return `(${sign(percent)}${Math.abs(percent).toFixed(1).replace('.', ',')}%) ${amount}`;
};

/** Mensagem do problema, ou null quando o arquivo pode ser enviado. */
export const validateBudgetFile = (file: { name: string; size: number }, maxBytes: number | null): string | null => {
    if (!FILE_PATTERN.test(file.name)) return 'Envie PDF, imagem (JPG ou PNG), Word ou Excel.';
    if (!file.size) return 'O arquivo está vazio.';
    if (maxBytes !== null && file.size > maxBytes) {
        return `O arquivo tem ${formatFileSize(file.size)}; o limite é ${formatFileSize(maxBytes)}.`;
    }
    return null;
};

export const validateBudgetFields = (fields: OrderBudgetFields): string | null => {
    if (!fields.description.trim() || !fields.budgetDate) return 'Preencha a descrição e a data.';
    if (fields.expiresAt && fields.expiresAt < fields.budgetDate) return 'A validade não pode ser anterior à data.';
    return null;
};
