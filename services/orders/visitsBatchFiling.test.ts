import { isVisitEligibleForBatchFiling, normalizePaymentDoc } from './visitsBatchFiling';

const ok = { ovProcessingId: 5, isFiled: false, ovAssetsAmount: 3, ovAssetsApprovedAmount: 3 };

describe('isVisitEligibleForBatchFiling', () => {
    it('aceita aprovada, não arquivada, com todos os ativos aprovados', () => {
        expect(isVisitEligibleForBatchFiling(ok)).toBe(true);
    });
    it('recusa quando não está no processamento 5', () => {
        expect(isVisitEligibleForBatchFiling({ ...ok, ovProcessingId: 4 })).toBe(false);
    });
    it('recusa visita já arquivada', () => {
        expect(isVisitEligibleForBatchFiling({ ...ok, isFiled: true })).toBe(false);
    });
    it('recusa visita sem ativos', () => {
        expect(isVisitEligibleForBatchFiling({ ...ok, ovAssetsAmount: 0, ovAssetsApprovedAmount: 0 })).toBe(false);
    });
    it('recusa quando há ativo ainda não aprovado', () => {
        expect(isVisitEligibleForBatchFiling({ ...ok, ovAssetsApprovedAmount: 2 })).toBe(false);
    });
});

describe('normalizePaymentDoc', () => {
    it('só espaços ou undefined viram null', () => {
        expect(normalizePaymentDoc('   ')).toBeNull();
        expect(normalizePaymentDoc(undefined)).toBeNull();
    });
    it('remove espaços das pontas', () => {
        expect(normalizePaymentDoc(' P-123 ')).toBe('P-123');
    });
});
