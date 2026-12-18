/** Diferença (km final − inicial) acima da qual o app pede confirmação dos valores. */
export const KM_CONFIRM_DIFFERENCE = 50;

/** Km final informado (≠ 0) com percurso maior que o limite: provável erro de digitação. */
export const needsKmConfirmation = (initial: number | null | undefined, final: number | null | undefined): boolean =>
    initial != null && final != null && final !== 0 && final - initial > KM_CONFIRM_DIFFERENCE;

/** Salto do Km inicial sobre o maior Km final já registrado que pede confirmação. */
export const KM_JUMP_LIMIT = 500;

export const isKmJump = (start: number | null | undefined, lastKm: number | null | undefined): boolean =>
    start != null && lastKm != null && start - lastKm > KM_JUMP_LIMIT;

/**
 * Km digitado no campo. O app mostra Km com ponto de milhar (119.278) e o
 * técnico costuma digitar igual: "119.681" num input numérico vira 119,681.
 * Ponto seguido de grupos de 3 dígitos é milhar; o resto segue parseFloat.
 */
export const parseKmInput = (value: string): number | null => {
    const text = value.trim();
    if (!text) return null;
    if (/^\d{1,3}(\.\d{3})+$/.test(text)) return parseInt(text.replace(/\./g, ''), 10);
    const n = parseFloat(text);
    return Number.isFinite(n) ? n : null;
};
