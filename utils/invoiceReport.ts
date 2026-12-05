import type { MaterialInvoice } from '../types';

type Invoice = Pick<MaterialInvoice, 'issuedAt' | 'status' | 'isOpening' | 'items'>;

/** `month` no formato do <input type="month"> ("2026-12"); vazio = todas. */
export const filterByMonth = <T extends { issuedAt: string }>(invoices: T[], month: string): T[] =>
    (month ? invoices.filter(n => String(n.issuedAt).startsWith(month)) : invoices);

export const invoiceValue = (invoice: Pick<MaterialInvoice, 'items'>): number =>
    invoice.items.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);

/** Soma das NFs que deram entrada (rascunho, cancelada e saldo inicial não são compra). */
export const entryTotal = (invoices: Invoice[]): number =>
    invoices.filter(n => n.status === 'finalized' && !n.isOpening).reduce((sum, n) => sum + invoiceValue(n), 0);

export const monthLabel = (month: string): string => (month ? `${month.slice(5, 7)}/${month.slice(0, 4)}` : 'Todos os meses');
