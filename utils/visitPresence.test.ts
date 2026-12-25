import { visitPresence } from './visitPresence';

const NOW = Date.parse('2026-12-25T12:00:00Z');
const target = { lat: -30, lng: -51 };
/** ~111 m por milésimo de grau de latitude. */
const leader = (offset: number, extra = {}) => ({
    latitude: -30 + offset, longitude: -51, trackerHeartbeatAt: '2026-12-25T11:58:00Z', trackerAccuracy: 20, ...extra,
});
const state = (l: Parameters<typeof visitPresence>[0], t: Parameters<typeof visitPresence>[1] = target) => visitPresence(l, t, NOW).state;

describe('visitPresence', () => {
    it('distingue no local e longe', () => {
        expect(state(leader(0.001))).toBe('on-site');
        expect(state(leader(0.07))).toBe('away');
    });

    it('não afirma nada quando o erro do GPS muda a resposta', () => {
        expect(state(leader(0.004, { trackerAccuracy: 400 }))).toBe('uncertain');
        expect(state(leader(0.001, { trackerAccuracy: 2000 }))).toBe('uncertain');
    });

    it('longe continua valendo com GPS impreciso se a distância supera o erro', () => {
        expect(state(leader(0.07, { trackerAccuracy: 1000 }))).toBe('away');
    });

    it('posição antiga ou sem horário não vira alerta', () => {
        const old = visitPresence(leader(0.07, { trackerHeartbeatAt: '2026-12-25T10:00:00Z' }), target, NOW);
        expect(old).toMatchObject({ state: 'stale', minutes: 120 });
        expect(state(leader(0.07, { trackerHeartbeatAt: undefined }))).toBe('stale');
    });

    it('sem posição do líder ou sem coordenadas do local', () => {
        expect(state(undefined)).toBe('no-leader-position');
        expect(visitPresence(leader(0), undefined, NOW).state).toBe('no-target');
    });
});
