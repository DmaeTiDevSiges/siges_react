import { planAvailability, toAvailabilityVersions } from './availabilitySyncPlan';

const H = 60 * 60 * 1000;
const NOW = 1000 * H;
const v = (cadastros = '1', units: Record<string, string> = { '13': '1' }) => ({ cadastros, units });
const input = (patch = {}) => ({ hasBase: true, savedAt: NOW - H, saved: v(), remote: v(), now: NOW, reconnect: false, ...patch });

describe('planAvailability', () => {
    it('nada mudou: não baixa, nem ao reconectar nem depois de 6 h', () => {
        expect(planAvailability(input({ reconnect: true, savedAt: NOW - 10 * H }))).toEqual({ action: 'none' });
    });
    it('base ausente, nunca baixada, sem versões salvas ou com 7 dias: completa', () => {
        for (const patch of [{ hasBase: false }, { savedAt: undefined }, { saved: undefined }, { savedAt: NOW - 7 * 24 * H }]) {
            expect(planAvailability(input(patch))).toEqual({ action: 'full' });
        }
    });
    it('cadastro mudou: completa', () => {
        expect(planAvailability(input({ remote: v('2') }))).toEqual({ action: 'full' });
    });
    it('só as unidades alteradas, novas ou removidas, em ordem', () => {
        const plan = planAvailability(input({ saved: v('1', { '13': '1', '14': '1' }), remote: v('1', { '13': '2', '15': '1' }) }));
        expect(plan).toEqual({ action: 'units', unitIds: ['13', '14', '15'] });
    });
    it('mais de 50 unidades alteradas: situação completa', () => {
        const units = Object.fromEntries(Array.from({ length: 51 }, (_, i) => [String(i + 1), '2']));
        expect(planAvailability(input({ remote: v('1', units) }))).toEqual({ action: 'status' });
    });
    it('sem a migration: 6 h completa, reconexão só a situação', () => {
        expect(planAvailability(input({ remote: null, savedAt: NOW - 6 * H }))).toEqual({ action: 'full' });
        expect(planAvailability(input({ remote: null, reconnect: true }))).toEqual({ action: 'status' });
        expect(planAvailability(input({ remote: null }))).toEqual({ action: 'none' });
    });
});

describe('toAvailabilityVersions', () => {
    it('não suportado: null; grupos ausentes: zero e vazio', () => {
        expect(toAvailabilityVersions({ supported: false, groups: {} })).toBeNull();
        expect(toAvailabilityVersions({ supported: true, groups: {} })).toEqual({ cadastros: '0', units: {} });
    });
});
