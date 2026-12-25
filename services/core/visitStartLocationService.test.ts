import { Capacitor } from '@capacitor/core';
import { CurrentPositionError, getCurrentPosition } from './currentPositionService';
import { ensureLocationToStartVisit, requiresLocationToStartVisit } from './visitStartLocationService';

jest.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: jest.fn(() => false) } }));
jest.mock('./currentPositionService', () => {
    class CurrentPositionError extends Error {
        constructor(public code: string, message: string) { super(message); }
    }
    return { CurrentPositionError, getCurrentPosition: jest.fn() };
});

const native = Capacitor.isNativePlatform as jest.Mock;
const position = getCurrentPosition as jest.Mock;
const setNavigator = (userAgent: string, maxTouchPoints = 0) =>
    Object.defineProperty(globalThis, 'navigator', { value: { userAgent, maxTouchPoints }, configurable: true });

const ANDROID = 'Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605';

beforeEach(() => {
    native.mockReturnValue(false);
    position.mockReset();
    setNavigator(ANDROID);
});

describe('requiresLocationToStartVisit', () => {
    it('exige no navegador do celular e no iPad que se apresenta como Mac', () => {
        expect(requiresLocationToStartVisit()).toBe(true);
        setNavigator(MAC, 5);
        expect(requiresLocationToStartVisit()).toBe(true);
    });

    it('não exige com data manual, no computador nem no app instalado', () => {
        expect(requiresLocationToStartVisit('2026-12-25T08:00')).toBe(false);
        setNavigator(MAC);
        expect(requiresLocationToStartVisit()).toBe(false);
        setNavigator(ANDROID);
        native.mockReturnValue(true);
        expect(requiresLocationToStartVisit()).toBe(false);
    });
});

describe('ensureLocationToStartVisit', () => {
    it('localização negada bloqueia sem segunda tentativa', async () => {
        position.mockRejectedValue(new CurrentPositionError('permission_denied', 'negada'));
        await expect(ensureLocationToStartVisit()).rejects.toMatchObject({ code: 'permission_denied' });
        expect(position).toHaveBeenCalledTimes(1);
    });

    it('sem GPS preciso, aceita a posição aproximada', async () => {
        position.mockRejectedValueOnce(new CurrentPositionError('timeout', 'tempo')).mockResolvedValueOnce({});
        await expect(ensureLocationToStartVisit()).resolves.toBeUndefined();
        expect(position).toHaveBeenLastCalledWith(expect.objectContaining({ enableHighAccuracy: false }));
    });

    it('sem nenhuma posição, bloqueia', async () => {
        position.mockRejectedValue(new CurrentPositionError('timeout', 'tempo'));
        await expect(ensureLocationToStartVisit()).rejects.toMatchObject({ code: 'timeout' });
    });
});
