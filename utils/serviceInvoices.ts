import type { ServiceInvoice } from '../types';

/**
 * Valor abatido da NF: quantidade × valor unitário do serviço, em centavos.
 * Mesmo arredondamento do banco (numeric): o toPrecision tira o resíduo do ponto flutuante.
 */
export const serviceInvoiceAmount = (quantity: number, unitPrice: number): number =>
    Math.round(Number(((quantity || 0) * (unitPrice || 0) * 100).toPrecision(12))) / 100;

/** Saldo que um serviço pode usar. Se a NF já é a dele, o que ele abate volta para a conta. */
export const availableBalance = (invoice: Pick<ServiceInvoice, 'id' | 'balance'>, currentInvoiceId?: string, currentAmount = 0): number =>
    invoice.id === currentInvoiceId ? (Math.round(invoice.balance * 100) + Math.round(currentAmount * 100)) / 100 : invoice.balance;

/** Relatório PDF: número da NF em cada serviço (mapa id do serviço → número). */
export const withServiceInvoiceNumbers = <T extends { id: string }>(services: T[], numbers: Record<string, string>): (T & { invoiceNumber?: string })[] =>
    services.map(s => (numbers[s.id] ? { ...s, invoiceNumber: numbers[s.id] } : s));
