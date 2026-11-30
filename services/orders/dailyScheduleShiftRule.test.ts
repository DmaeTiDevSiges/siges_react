import { removesLastShiftWithOrders } from './dailyScheduleShiftRule';
import type { AvailabilityByTeam } from './dailyScheduleAvailability';

const only: AvailabilityByTeam = { '2': { status: 'available', shifts: ['TN'] } };
const both: AvailabilityByTeam = { '2': { status: 'available', shifts: ['TN', 'TE'] } };
const teams = [{ id: '2:a', teamId: '2' }, { id: '2:b', teamId: '2' }];
const base = {
    teamId: '2', shift: 'TN' as const, active: false, availability: only, teams,
    columns: { '2:a': [{}], '2:b': [] } as Record<string, unknown[]>,
};

describe('removesLastShiftWithOrders', () => {
    it('desligar o único turno com OS', () => expect(removesLastShiftWithOrders(base)).toBe(true));
    it('ligar um turno', () => expect(removesLastShiftWithOrders({ ...base, active: true })).toBe(false));
    it('com os dois turnos ligados', () => expect(removesLastShiftWithOrders({ ...base, availability: both })).toBe(false));
    it('sem OS', () => expect(removesLastShiftWithOrders({ ...base, columns: { '2:a': [] } })).toBe(false));
    it('OS na segunda coluna da mesma equipe', () =>
        expect(removesLastShiftWithOrders({ ...base, columns: { '2:a': [], '2:b': [{}] } })).toBe(true));
    it('sem disponibilidade carregada', () => expect(removesLastShiftWithOrders({ ...base, availability: {} })).toBe(false));
});
