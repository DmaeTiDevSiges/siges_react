import { isShiftChanged, shiftReferenceDateToSave } from './shiftSchedule';

describe('shiftReferenceDateToSave', () => {
    it.each([
        ['12X36', '2026-12-17', '2026-12-17'], ['SEG_SEX', '2026-12-17', null],
        [null, '2026-12-17', null], ['12X36', '', null],
    ] as const)('regime %s, data "%s" → %s', (regime, date, expected) =>
        expect(shiftReferenceDateToSave(regime, date)).toBe(expected));
});

describe('isShiftChanged', () => {
    const base = { shiftStart: '07:00:00', shiftEnd: '19:00:00', workRegime: '12X36' as const, shiftReferenceDate: '2026-12-17' };
    it.each([
        ['igual', base, false],
        ['só formato da hora', { ...base, shiftStart: '07:00', shiftEnd: '19:00' }, false],
        ['início', { ...base, shiftStart: '08:00:00' }, true],
        ['fim', { ...base, shiftEnd: '18:00:00' }, true],
        ['regime', { ...base, workRegime: 'SEG_SEX' as const }, true],
        ['dia de referência', { ...base, shiftReferenceDate: null }, true],
    ])('%s → %s', (_name, other, expected) => expect(isShiftChanged(base, other)).toBe(expected));

    it('sem dia de referência: nulo e ausente são iguais', () => {
        expect(isShiftChanged({ shiftReferenceDate: null }, {})).toBe(false);
    });
});
