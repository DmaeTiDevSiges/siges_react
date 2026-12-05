import type { StockStatementEntry } from '../types';

export interface LedgerRow extends StockStatementEntry {
    /** Saldo do almoxarifado depois deste movimento. */
    balance: number;
}

export interface Ledger {
    rows: LedgerRow[];
    entries: number;
    uses: number;
    /** Líquido dos ajustes (entradas menos saídas). */
    adjustments: number;
}

// Arredonda para a soma de frações não virar 0,30000000000000004.
const round = (value: number) => Math.round(value * 10000) / 10000;
const day = (date: string) => String(date || '').slice(0, 10);

/**
 * Extrato tipo conta corrente: parcelas iguais do mesmo dia viram uma linha, o
 * saldo é acumulado em ordem cronológica (no dia, entradas antes dos usos) e a
 * lista volta do mais recente ao mais antigo.
 */
export const buildLedger = (movements: StockStatementEntry[]): Ledger => {
    const grouped = new Map<string, StockStatementEntry>();
    for (const m of movements) {
        // Cada ajuste tem justificativa própria: não se agrupa.
        const key = [m.id || '', day(m.date), m.kind, m.invoiceNumber, m.unitPrice, m.visitId, m.ovaId, m.assetDescription].join('|');
        const line = grouped.get(key);
        if (line) line.quantity = round(line.quantity + m.quantity);
        else grouped.set(key, { ...m });
    }
    const order = (m: StockStatementEntry) => `${day(m.date)}|${m.kind === 'entry' ? 0 : 1}|${m.date}`;
    let balance = 0;
    let entries = 0;
    let uses = 0;
    let adjustments = 0;
    const rows = [...grouped.values()]
        .sort((a, b) => order(a).localeCompare(order(b)))
        .map(m => {
            // Correção de preço move o saldo de lote: não altera quantidades.
            const delta = m.kind === 'entry' || m.kind === 'adjust_in' ? m.quantity : m.kind === 'price' ? 0 : -m.quantity;
            if (m.kind === 'entry') entries = round(entries + m.quantity);
            else if (m.kind === 'use') uses = round(uses + m.quantity);
            else adjustments = round(adjustments + delta);
            balance = round(balance + delta);
            return { ...m, balance };
        });
    return { rows: rows.reverse(), entries, uses, adjustments };
};
