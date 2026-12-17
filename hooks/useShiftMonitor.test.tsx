import { renderHook } from '@testing-library/react';

const mockAvailability = jest.fn(async (..._args: unknown[]) => {});
jest.mock('../services/dataService', () => ({
    dataService: { updateUserAvailability: (...args: unknown[]) => mockAvailability(...args) },
}));

import { useShiftMonitor } from './useShiftMonitor';

/** Horário de Brasília (UTC-3). */
const at = (time: string) => jest.useFakeTimers().setSystemTime(new Date(`2026-12-17T${time}:00-03:00`));
const run = (shiftStart: string, shiftEnd: string, isAvailable = true) => renderHook(() =>
    useShiftMonitor({ id: '1', shiftStart, shiftEnd, isAvailable, isOvInProgress: false } as never),
).result.current.showShiftAlert;

beforeEach(() => { jest.clearAllMocks(); localStorage.clear(); });
afterEach(() => jest.useRealTimers());

describe('useShiftMonitor', () => {
    it.each([
        ['22:00', '19:00', '07:00', false], ['02:00', '19:00', '07:00', false],
        ['07:00', '19:00', '07:00', true], ['12:00', '19:00', '07:00', true],
        ['12:00', '08:00', '18:00', false], ['18:00', '08:00', '18:00', true], ['07:30', '08:00', '18:00', true],
    ])('às %s, expediente %s–%s: alerta de fim = %s', (now, start, end, expected) => {
        at(now);
        expect(run(start, end).show).toBe(expected);
    });

    it('torna disponível durante o turno da noite', () => {
        at('22:00');
        run('19:00', '07:00', false);
        expect(mockAvailability).toHaveBeenCalledWith('1', true, null);
    });
});
