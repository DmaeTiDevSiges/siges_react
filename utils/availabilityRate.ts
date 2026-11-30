/**
 * Rateio da disponibilidade (fração de 0 a 1) de cada posição de um setor.
 * Spec: docs/superpowers/specs/2026-11-28-rateio-disponibilidade-design.md
 */

export type RateTone = 'green' | 'red' | 'gray';

/** O banco pode devolver texto ou nulo; o que não for número vale 0. */
const toRate = (value: unknown): number => Number(value) || 0;

const formatPercent = (rate: number): string =>
    `${String(Math.round(rate * 10000) / 100).replace('.', ',')}%`;

const SAME_RATE = 1e-6;

export const getRateBadge = (configured: unknown, current: unknown): { label: string; tone: RateTone } => {
    const total = toRate(configured);
    const counting = toRate(current);

    if (Math.abs(counting - total) < SAME_RATE) {
        return { label: `Rateio ${formatPercent(total)}`, tone: total === 0 ? 'gray' : 'green' };
    }
    // Contando mais que o cadastrado: o rateio foi reduzido depois do informe
    return {
        label: `Rateio ${formatPercent(counting)} de ${formatPercent(total)}`,
        tone: counting < total ? 'red' : 'gray',
    };
};

/** Até 0,1 ponto de diferença é arredondamento do cadastro (3 × 0,33333). */
const TOTAL_TOLERANCE = 0.001;

export const getRateTotal = (rows: { asset_available_rate?: unknown }[]): { label: string; isComplete: boolean } => {
    const sum = rows.reduce((acc, row) => acc + toRate(row.asset_available_rate), 0);
    // A folga de 1e-9 mantém os limites 99,9% e 100,1% dentro da tolerância
    const isComplete = Math.abs(sum - 1) <= TOTAL_TOLERANCE + 1e-9;
    return { label: `Soma dos rateios: ${formatPercent(isComplete ? 1 : sum)}`, isComplete };
};
