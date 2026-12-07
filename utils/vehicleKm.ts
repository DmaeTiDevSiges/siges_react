/** Diferença (km final − inicial) acima da qual o app pede confirmação dos valores. */
export const KM_CONFIRM_DIFFERENCE = 50;

/** Km final informado (≠ 0) com percurso maior que o limite: provável erro de digitação. */
export const needsKmConfirmation = (initial: number | null | undefined, final: number | null | undefined): boolean =>
    initial != null && final != null && final !== 0 && final - initial > KM_CONFIRM_DIFFERENCE;

/** Salto do Km inicial sobre o maior Km final já registrado que pede confirmação. */
export const KM_JUMP_LIMIT = 500;

export const isKmJump = (start: number | null | undefined, lastKm: number | null | undefined): boolean =>
    start != null && lastKm != null && start - lastKm > KM_JUMP_LIMIT;
