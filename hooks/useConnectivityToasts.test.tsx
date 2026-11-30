import { act, renderHook } from '@testing-library/react';

const mockToast = { error: jest.fn(), success: jest.fn() };
jest.mock('sonner', () => ({ toast: { error: (...a: unknown[]) => mockToast.error(...a), success: (...a: unknown[]) => mockToast.success(...a) } }));

import { OFFLINE_NOTICE_DELAY_MS, useConnectivityToasts } from './useConnectivityToasts';

const setup = (online = true) => renderHook(
    ({ isConnected, type }: { isConnected: boolean; type: string | null }) => useConnectivityToasts(isConnected, type),
    { initialProps: { isConnected: online, type: online ? 'wifi' : null } as { isConnected: boolean; type: string | null } },
);
const wait = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });

beforeEach(() => { jest.useFakeTimers(); mockToast.error.mockReset(); mockToast.success.mockReset(); });
afterEach(() => { jest.useRealTimers(); });

describe('useConnectivityToasts', () => {
    it('espera 5 segundos', () => expect(OFFLINE_NOTICE_DELAY_MS).toBe(5000));

    it('queda curta não avisa nem a queda nem a volta', () => {
        const { rerender } = setup();
        rerender({ isConnected: false, type: null });
        wait(4999);
        rerender({ isConnected: true, type: 'wifi' });
        wait(10000);
        expect(mockToast.error).not.toHaveBeenCalled();
        expect(mockToast.success).not.toHaveBeenCalled();
    });

    it('queda que dura avisa uma vez, e a volta também', () => {
        const { rerender } = setup();
        rerender({ isConnected: false, type: null });
        wait(4999);
        expect(mockToast.error).not.toHaveBeenCalled();
        wait(1);
        wait(60000);
        expect(mockToast.error).toHaveBeenCalledTimes(1);
        expect(mockToast.error).toHaveBeenCalledWith('⚠️ Sem conexão de internet', { description: 'Verifique sua conexão WiFi ou dados móveis', duration: 5000 });
        rerender({ isConnected: true, type: 'wifi' });
        expect(mockToast.success).toHaveBeenCalledTimes(1);
        expect(mockToast.success).toHaveBeenCalledWith('✅ Conectado novamente via WIFI', { duration: 3000 });
    });

    it('sinal oscilando recomeça a contagem a cada queda', () => {
        const { rerender } = setup();
        for (let i = 0; i < 5; i++) {
            rerender({ isConnected: false, type: null });
            wait(3000);
            rerender({ isConnected: true, type: '4g' });
            wait(500);
        }
        expect(mockToast.error).not.toHaveBeenCalled();
        expect(mockToast.success).not.toHaveBeenCalled();
    });

    it('mudança do tipo de rede sem internet não reinicia a contagem', () => {
        const { rerender } = setup();
        rerender({ isConnected: false, type: null });
        wait(3000);
        rerender({ isConnected: false, type: 'unknown' });
        wait(2000);
        expect(mockToast.error).toHaveBeenCalledTimes(1);
    });

    it('abrir o app já sem internet avisa depois da espera', () => {
        setup(false);
        wait(5000);
        expect(mockToast.error).toHaveBeenCalledTimes(1);
    });

    it('conectado desde o início não avisa nada', () => {
        setup();
        wait(60000);
        expect(mockToast.error).not.toHaveBeenCalled();
        expect(mockToast.success).not.toHaveBeenCalled();
    });

    it('ao desmontar cancela o aviso pendente', () => {
        const { rerender, unmount } = setup();
        rerender({ isConnected: false, type: null });
        unmount();
        wait(10000);
        expect(mockToast.error).not.toHaveBeenCalled();
    });
});
