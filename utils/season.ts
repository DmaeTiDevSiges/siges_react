import { useSyncExternalStore } from 'react';

/**
 * Temas de fim de ano do app, trocados sozinhos pela data (horário de São Paulo, vale offline):
 * Natal até 25/12/2026, Ano Novo de 26/12/2026 a 01/01/2027 e, depois, o visual normal.
 * Mesmas datas da landing (public/seasonal.js) — tests/landing/seasonal.test.ts confere as duas.
 *
 * Marca <html data-season="…">; as cores ficam no bloco "Temas de fim de ano" do index.css.
 * Para conferir outra data: /app?data=2026-12-31T23:59:50 (só muda o tema).
 */
export type Season = 'christmas' | 'new-year';

const CHRISTMAS_START = Date.parse('2026-12-20T00:00:00-03:00');
const NEW_YEAR_START = Date.parse('2026-12-26T00:00:00-03:00');
const NEW_YEAR_DAY = Date.parse('2027-01-01T00:00:00-03:00');
const SEASON_END = Date.parse('2027-01-02T00:00:00-03:00');
const BOUNDARIES = [CHRISTMAS_START, NEW_YEAR_START, NEW_YEAR_DAY, SEASON_END];
const MAX_WAIT = 60 * 60 * 1000;

export const seasonAt = (ms: number): Season | null => {
    if (ms >= CHRISTMAS_START && ms < NEW_YEAR_START) return 'christmas';
    if (ms >= NEW_YEAR_START && ms < SEASON_END) return 'new-year';
    return null;
};

export const seasonGreetingAt = (ms: number): string => {
    const season = seasonAt(ms);
    if (season === 'christmas') return 'Feliz Natal e boas festas!';
    if (season === 'new-year') return ms >= NEW_YEAR_DAY ? 'Feliz 2027!' : 'Que venha 2027!';
    return '';
};

/** Diferença até a data simulada por ?data=AAAA-MM-DD[THH:MM[:SS]]; 0 sem simulação. */
export const simulatedOffset = (search: string, nowMs: number): number => {
    const m = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2})(:\d{2})?)?$/.exec(new URLSearchParams(search).get('data') || '');
    if (!m) return 0;
    const start = Date.parse(`${m[1]}T${m[2] || '12:00'}${m[3] || ':00'}-03:00`);
    return Number.isNaN(start) ? 0 : start - nowMs;
};

let offset = 0;
let current: Season | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

export const seasonNow = () => Date.now() + offset;

const refresh = () => {
    const now = seasonNow();
    const season = seasonAt(now);
    if (season) document.documentElement.dataset.season = season;
    else delete document.documentElement.dataset.season;
    if (season !== current) {
        current = season;
        listeners.forEach((l) => l());
    }
    clearTimeout(timer);
    const next = BOUNDARIES.find((b) => b > now);
    if (next !== undefined) timer = setTimeout(refresh, Math.min(next - now, MAX_WAIT));
};

const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };

/** Chamar uma vez, antes do primeiro render. Troca sozinho na virada, inclusive ao voltar do segundo plano. */
export const installSeason = () => {
    offset = simulatedOffset(window.location.search, Date.now());
    refresh();
    document.removeEventListener('visibilitychange', onVisible);
    document.addEventListener('visibilitychange', onVisible);
};

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** Tema vigente; null = visual normal. */
export const useSeason = (): Season | null => useSyncExternalStore(subscribe, () => current);
