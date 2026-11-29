import { availabilityOf, toAvailabilityByTeam } from './dailyScheduleAvailability';

describe('disponibilidade da programação diária', () => {
    it('traduz as cinco situações', () => {
        const map = toAvailabilityByTeam([
            { teamId: '1', shifts: ['TN'], monthFilled: true },
            { teamId: '2', shifts: ['TE'], monthFilled: true },
            { teamId: '3', shifts: ['TN', 'TE'], monthFilled: true },
            { teamId: '4', shifts: [], monthFilled: true },
            { teamId: '5', shifts: [], monthFilled: false },
        ]);
        expect(map['1']).toEqual({ status: 'available', shifts: ['TN'] });
        expect(map['2']).toEqual({ status: 'available', shifts: ['TE'] });
        expect(map['3']).toEqual({ status: 'available', shifts: ['TN', 'TE'] });
        expect(map['4']).toEqual({ status: 'unavailable' });
        expect(map['5']).toEqual({ status: 'unknown' });
    });

    it('equipe fora da resposta (não avaliável) é sem informação', () => {
        expect(availabilityOf({}, '99')).toEqual({ status: 'unknown' });
    });
});
