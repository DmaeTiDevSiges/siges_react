import type { AdjustmentReason } from '../types';

export const ADJUSTMENT_REASONS: Record<AdjustmentReason, string> = {
    loss: 'Perda',
    breakage: 'Quebra',
    count: 'Diferença de contagem',
    typo: 'Erro de digitação',
    supplier_return: 'Devolução ao fornecedor',
    other: 'Outro',
};
