import { act, renderHook } from '@testing-library/react';

import { useShiftMonitor } from './useShiftMonitor';

const onBecomeAvailable = jest.fn();

/** Horário de Brasília (UTC-3). */
const at = (time: string) => jest.useFakeTimers().setSystemTime(new Date(`2026-12-17T${time}:00-03:00`));
const run = (shiftStart: string, shiftEnd: string, isAvailable = true) => renderHook(() =>
    useShiftMonitor({ id: '1', shiftStart, shiftEnd, isAvailable, isOvInProgress: false } as never, 'dashboard', onBecomeAvailable),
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
        expect(onBecomeAvailable).toHaveBeenCalledTimes(1);
    });

    it('fora do expediente, abrir ou recarregar o app torna disponível, uma vez só', () => {
        at('21:00');
        expect(run('08:00', '18:00', false).show).toBe(false);
        act(() => { jest.advanceTimersByTime(120_000); });
        expect(onBecomeAvailable).toHaveBeenCalledTimes(1);
    });

    const navigate = (time: string, first: string, over = {}) => {
        at(time);
        const user = { id: '1', shiftStart: '08:00', shiftEnd: '18:00', isAvailable: false, isOvInProgress: false, ...over };
        return renderHook(
            ({ screen, isAvailable }) => useShiftMonitor({ ...user, isAvailable } as never, screen, onBecomeAvailable),
            { initialProps: { screen: first, isAvailable: user.isAvailable } },
        );
    };

    it.each(['10:00', '21:00'])('às %s, torna disponível ao sair do Perfil, não antes', (time) => {
        const { rerender } = navigate(time, 'profile');
        act(() => { jest.advanceTimersByTime(120_000); });
        expect(onBecomeAvailable).not.toHaveBeenCalled();
        rerender({ screen: 'dashboard', isAvailable: false });
        expect(onBecomeAvailable).toHaveBeenCalledTimes(1);
    });

    it('fora do expediente, navegar entre outras páginas também torna disponível', () => {
        const { rerender } = navigate('21:00', 'dashboard');
        onBecomeAvailable.mockClear(); // a da abertura
        rerender({ screen: 'orders', isAvailable: false });
        expect(onBecomeAvailable).toHaveBeenCalledTimes(1);
    });

    it('fora do expediente, ir para o Perfil ou estar em visita não muda o status', () => {
        navigate('21:00', 'dashboard', { isAvailable: true }).rerender({ screen: 'profile', isAvailable: false });
        navigate('21:00', 'dashboard', { isOvInProgress: true }).rerender({ screen: 'orders', isAvailable: false });
        expect(onBecomeAvailable).not.toHaveBeenCalled();
    });

    it('ficar indisponível sem trocar de página não é desfeito fora do expediente', () => {
        navigate('21:00', 'dashboard', { isAvailable: true }).rerender({ screen: 'dashboard', isAvailable: false });
        expect(onBecomeAvailable).not.toHaveBeenCalled();
    });

    it('depois de voltar a disponível navegando, o aviso de fim de expediente espera 15 minutos', () => {
        const { rerender, result } = navigate('21:00', 'profile');
        rerender({ screen: 'dashboard', isAvailable: false });
        rerender({ screen: 'dashboard', isAvailable: true });
        expect(result.current.showShiftAlert.show).toBe(false);
        act(() => { jest.advanceTimersByTime(16 * 60_000); });
        expect(result.current.showShiftAlert.show).toBe(true);
    });
});
