import { isShiftRuleRejection, removesLastShiftWithOrders } from './dailyScheduleShiftRule';
import type { AvailabilityByTeam } from './dailyScheduleAvailability';

const only: AvailabilityByTeam = { '2': { status: 'available', shifts: ['TN'] } };
const both: AvailabilityByTeam = { '2': { status: 'available', shifts: ['TN', 'TE'] } };
const teams = [{ id: '2:a', teamId: '2' }, { id: '2:b', teamId: '2' }];
const base = {
    teamId: '2', shift: 'TN' as const, active: false, availability: only, teams,
    columns: { '2:a': [{}], '2:b': [] } as Record<string, unknown[]>,
};

describe('isShiftRuleRejection', () => {
    it('reconhece a recusa da migration 20261216', () => expect(isShiftRuleRejection({
        code: 'P0001', message: 'Equipe EQ-2 está sem turno em 30/11/2026. Lance TN ou TE antes de programar a OS 10.1.',
    })).toBe(true));
    it('outros erros não', () => {
        expect(isShiftRuleRejection(new Error('Failed to fetch'))).toBe(false);
        expect(isShiftRuleRejection(undefined)).toBe(false);
    });
});

describe('removesLastShiftWithOrders', () => {
    it('desligar o único turno com OS', () => expect(removesLastShiftWithOrders(base)).toBe(true));
    it('ligar um turno', () => expect(removesLastShiftWithOrders({ ...base, active: true })).toBe(false));
    it('com os dois turnos ligados', () => expect(removesLastShiftWithOrders({ ...base, availability: both })).toBe(false));
    it('sem OS', () => expect(removesLastShiftWithOrders({ ...base, columns: { '2:a': [] } })).toBe(false));
    it('OS na segunda coluna da mesma equipe', () =>
        expect(removesLastShiftWithOrders({ ...base, columns: { '2:a': [], '2:b': [{}] } })).toBe(true));
    it('sem disponibilidade carregada', () => expect(removesLastShiftWithOrders({ ...base, availability: {} })).toBe(false));
});
