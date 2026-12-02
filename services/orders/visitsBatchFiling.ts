/** Regras puras do arquivamento em lote de visitas aprovadas. */

export interface BatchFilingCandidate {
    ovProcessingId?: number;
    isFiled?: boolean;
    ovAssetsAmount?: number;
    ovAssetsApprovedAmount?: number;
}

/** Elegível: processamento 5 (Aprovada), não arquivada e todos os ativos aprovados. */
export const isVisitEligibleForBatchFiling = (v: BatchFilingCandidate): boolean => {
    const total = v.ovAssetsAmount || 0;
    return Number(v.ovProcessingId) === 5 && !v.isFiled && total > 0 && total === (v.ovAssetsApprovedAmount || 0);
};

/** Documento de pagamento: espaços das pontas removidos; vazio vira null. */
export const normalizePaymentDoc = (raw: string | undefined): string | null => {
    const value = (raw ?? '').trim();
    return value === '' ? null : value;
};
