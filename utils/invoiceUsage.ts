import type { MaterialInvoice, MaterialInvoiceItem } from '../types';

export interface InvoiceUsage {
    state: 'unused' | 'partial' | 'used';
    label: string;
}

/**
 * Quanto da nota já saiu do estoque, em valor (em quantidade se a nota não tem
 * valor). "Finalizada" fala só da entrada; isto fala do consumo.
 */
export const invoiceUsage = (status: MaterialInvoice['status'], items: MaterialInvoiceItem[]): InvoiceUsage | null => {
    if (status !== 'finalized' || items.length === 0) return null;
    const left = (i: MaterialInvoiceItem) => i.balance ?? i.quantity;
    if (items.every(i => left(i) <= 0)) return { state: 'used', label: 'Totalmente usada' };
    if (items.every(i => left(i) >= i.quantity)) return { state: 'unused', label: 'Sem uso' };
    const byValue = items.some(i => i.unitPrice > 0);
    const weight = (i: MaterialInvoiceItem) => (byValue ? i.unitPrice : 1);
    const total = items.reduce((sum, i) => sum + i.quantity * weight(i), 0);
    const used = items.reduce((sum, i) => sum + (i.quantity - left(i)) * weight(i), 0);
    const percent = (used / total) * 100;
    // Nunca mostra 0% ou 100% quando há uso e ainda há saldo.
    const text = percent < 1 ? '<1%' : `${Math.min(99, Math.round(percent))}%`;
    return { state: 'partial', label: `Parcialmente usada · ${text}` };
};
