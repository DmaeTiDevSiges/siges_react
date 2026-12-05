import { buildLedger } from './materialLedger';

const m = (over: object) => ({ date: '2026-12-04', kind: 'use' as const, quantity: 1, unitPrice: 55.9, invoiceNumber: '123456', visitId: '2950', assetDescription: 'Bomba', ...over });

describe('buildLedger', () => {
    it('agrupa usos iguais, calcula o saldo após cada linha e lista do mais recente ao mais antigo', () => {
        const ledger = buildLedger([
            m({ date: '2026-12-04T10:00:00' }),
            m({ date: '2026-12-04T11:00:00' }),
            m({ date: '2026-12-04', kind: 'entry', quantity: 10, visitId: undefined, assetDescription: undefined }),
            m({ date: '2026-12-05T08:00:00', visitId: '3000' }),
        ]);
        expect(ledger.rows.map(r => [r.kind, r.visitId, r.quantity, r.balance])).toEqual([
            ['use', '3000', 1, 7], ['use', '2950', 2, 8], ['entry', undefined, 10, 10],
        ]);
        expect(ledger).toMatchObject({ entries: 10, uses: 3 });
    });

    it('frações não acumulam erro e sem movimentos fica zerado', () => {
        expect(buildLedger([m({ kind: 'entry', quantity: 0.3 }), m({ quantity: 0.1 }), m({ quantity: 0.2, visitId: '1' })]).rows[0].balance).toBe(0);
        expect(buildLedger([])).toEqual({ rows: [], entries: 0, uses: 0, adjustments: 0 });
    });
});

describe('buildLedger com ajustes', () => {
    it('ajuste entra no saldo, correção de preço não; ajustes iguais ficam em linhas próprias', () => {
        const ledger = buildLedger([
            m({ date: '2026-12-01', kind: 'entry', quantity: 10 }),
            m({ date: '2026-12-02T08:00:00', quantity: 3 }),
            m({ id: '1', date: '2026-12-03T08:00:00', kind: 'adjust_out', quantity: 1, visitId: undefined }),
            m({ id: '2', date: '2026-12-03T08:00:00', kind: 'adjust_out', quantity: 1, visitId: undefined }),
            m({ id: '3', date: '2026-12-04T08:00:00', kind: 'adjust_in', quantity: 1, visitId: undefined }),
            m({ id: '4', date: '2026-12-05T08:00:00', kind: 'price', quantity: 6, visitId: undefined }),
        ]);
        expect(ledger.rows).toHaveLength(6);
        expect(ledger.rows[0]).toMatchObject({ kind: 'price', balance: 6 });
        expect(ledger).toMatchObject({ entries: 10, uses: 3, adjustments: -1 });
    });
});
