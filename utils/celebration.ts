/**
 * Contagem regressiva e festa da virada (Natal e Ano Novo), por cima de qualquer tela.
 * Horário de São Paulo; respeita a data simulada de utils/season.ts (/app?data=2026-12-24T23:59:40).
 *
 * Linha do tempo de cada virada T:  [T-15s, T) contagem 15 → 1;  [T, T+30s) animação.
 */
export type CelebrationKind = 'christmas' | 'new-year';

export type CelebrationPhase =
    | { kind: CelebrationKind; target: number; phase: 'countdown'; seconds: number }
    | { kind: CelebrationKind; target: number; phase: 'party'; elapsedMs: number };

export const COUNTDOWN_MS = 15_000;
export const PARTY_MS = 30_000;

export const CELEBRATIONS: { kind: CelebrationKind; target: number }[] = [
    { kind: 'christmas', target: Date.parse('2026-12-25T00:00:00-03:00') },
    { kind: 'new-year', target: Date.parse('2027-01-01T00:00:00-03:00') },
];

export const celebrationAt = (ms: number): CelebrationPhase | null => {
    for (const { kind, target } of CELEBRATIONS) {
        if (ms >= target - COUNTDOWN_MS && ms < target) {
            return { kind, target, phase: 'countdown', seconds: Math.ceil((target - ms) / 1000) };
        }
        if (ms >= target && ms < target + PARTY_MS) {
            return { kind, target, phase: 'party', elapsedMs: ms - target };
        }
    }
    return null;
};

/** Milissegundos até a próxima contagem começar; null se não houver mais nenhuma. */
export const msUntilNextCelebration = (ms: number): number | null => {
    const next = CELEBRATIONS.map((c) => c.target - COUNTDOWN_MS).find((start) => start > ms);
    return next === undefined ? null : next - ms;
};

export const celebrationTitle = (kind: CelebrationKind): string =>
    kind === 'christmas' ? 'Feliz Natal!' : 'Feliz 2027!';

export const countdownLabel = (kind: CelebrationKind): string =>
    kind === 'christmas' ? 'O Natal chega em' : '2027 chega em';
