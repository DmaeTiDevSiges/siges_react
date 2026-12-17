import { isTwelveHourShift, shiftReferenceDateToSave } from './shiftSchedule';

describe('isTwelveHourShift', () => {
    it.each([
        ['08:00', '18:00', false], ['07:00', '19:00', true], ['19:00', '07:00', true],
        ['19:00:00', '07:00:00', true], ['22:00', '06:00', false], ['08:00', '08:00', false], ['', '', false],
    ])('%s–%s → %s', (start, end, expected) => expect(isTwelveHourShift(start, end)).toBe(expected));
});

describe('shiftReferenceDateToSave', () => {
    it('mantém a data no expediente de 12h', () => {
        expect(shiftReferenceDateToSave('07:00', '19:00', '2026-12-17')).toBe('2026-12-17');
    });
    it('apaga a data no expediente menor que 12h', () => {
        expect(shiftReferenceDateToSave('08:00', '18:00', '2026-12-17')).toBeNull();
    });
});
