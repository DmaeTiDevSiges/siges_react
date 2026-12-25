import { act, renderHook } from '@testing-library/react';

let mockNative = true;
const mockRequestActivity = jest.fn();
jest.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => mockNative, getPlatform: () => (mockNative ? 'android' : 'web') } }));
const mockService = { start: jest.fn(), stop: jest.fn(), getStatus: jest.fn() };
jest.mock('../services/core/locationServicePlugin', () => ({ LocationService: {
    start: (...a: unknown[]) => mockService.start(...a), stop: () => mockService.stop(), getStatus: () => mockService.getStatus(),
} }));
jest.mock('../services/core/permissionService', () => ({ permissionService: { requestLocationPermission: () => Promise.resolve({ level: 'foreground', locationServicesDisabled: false }), requestActivityRecognitionPermission: () => mockRequestActivity() } }));
jest.mock('../services/dataService', () => ({ dataService: {
    issueTrackerToken: () => Promise.resolve('token'), revokeTrackerToken: () => Promise.resolve(), getAppConfig: () => Promise.resolve({}), updateUserLocation: () => Promise.resolve(),
} }));
const mockLog = jest.fn();
jest.mock('../services/core/clientDiagnosticsService', () => ({ logClientEvent: (...a: unknown[]) => mockLog(...a) }));
jest.mock('../services/core/networkSnapshot', () => ({ networkSnapshot: () => ({}) }));
const mockWarning = jest.fn();
jest.mock('sonner', () => ({ toast: { warning: (...a: unknown[]) => mockWarning(...a) } }));

import { useLocationTracker } from './useLocationTracker';

const OK = { trackingEnabled: true, running: true, backgroundLocation: true, ignoringBatteryOptimizations: true };
const advance = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const backToApp = async () => { act(() => { document.dispatchEvent(new Event('visibilitychange')); }); await advance(100); };
const track = async () => { const view = renderHook(() => useLocationTracker('7', 180, 0, false, true, null, null, true)); await advance(100); return view; };
const logged = (stage: string) => mockLog.mock.calls.filter(c => c[2]?.extra?.stage === stage);

beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    localStorage.clear();
    mockNative = true;
    mockService.start.mockResolvedValue(undefined);
    mockService.stop.mockResolvedValue(undefined);
    mockService.getStatus.mockResolvedValue(OK);
});
afterEach(() => jest.useRealTimers());

describe('app Android: serviço nativo', () => {
    it('funcionando: voltar ao app não religa', async () => {
        await track();
        await advance(20_000);
        await backToApp();
        expect(mockService.start).toHaveBeenCalledTimes(1);
    });

    it.each([
        ['encerrado pelo Android', { running: false }],
        ['desligado pelo servidor', { trackingEnabled: false, running: false }],
        ['desligado, em APK antigo sem "running"', { trackingEnabled: false, running: undefined }],
    ])('%s: voltar ao app religa', async (_name, status) => {
        await track();
        await advance(20_000);
        mockService.getStatus.mockResolvedValue({ ...OK, ...status });
        await backToApp();
        expect(mockService.start).toHaveBeenCalledTimes(2);
        expect(logged('native_recover')).toHaveLength(1);
    });

    it('sem "Atividade física": explica e pede pelo toque, uma vez por dia', async () => {
        mockService.getStatus.mockResolvedValue({ ...OK, activityRecognition: false });
        (await track()).unmount();
        await track();
        expect(mockWarning).toHaveBeenCalledTimes(1);
        const [text, options] = mockWarning.mock.calls[0];
        expect(text).toContain('Atividade física');
        expect(mockRequestActivity).not.toHaveBeenCalled();
        options.action.onClick();
        expect(mockRequestActivity).toHaveBeenCalledTimes(1);
    });

    it('permissão concedida ou APK antigo: não avisa', async () => {
        await track();
        mockService.getStatus.mockResolvedValue({ ...OK, activityRecognition: true });
        await track();
        expect(mockWarning).not.toHaveBeenCalled();
    });

    it('parando repetidamente: não religa mais de uma vez a cada 5 minutos', async () => {
        await track();
        mockService.getStatus.mockResolvedValue({ ...OK, running: false });
        await advance(4 * 60_000);
        expect(mockService.start).toHaveBeenCalledTimes(2);
        await advance(4 * 60_000);
        expect(mockService.start).toHaveBeenCalledTimes(3);
    });
});

describe('navegador: localização negada', () => {
    let deny: (e: object) => void = () => {};
    const watchPosition = jest.fn((_ok: unknown, error: (e: object) => void) => { deny = error; return 1; });
    let permission: { state: string; addEventListener: (t: string, fn: () => void) => void; removeEventListener: () => void };
    let permissionChanged = () => {};

    beforeEach(() => {
        mockNative = false;
        permission = { state: 'denied', addEventListener: (_t, fn) => { permissionChanged = fn; }, removeEventListener: () => {} };
        Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { watchPosition, clearWatch: jest.fn() } });
        Object.defineProperty(navigator, 'permissions', { configurable: true, value: { query: () => Promise.resolve(permission) } });
    });
    const denied = () => act(() => { deny({ code: 1, PERMISSION_DENIED: 1, message: 'User denied Geolocation' }); });

    it('avisa e registra uma vez, sem insistir', async () => {
        await track();
        denied();
        expect(mockWarning).toHaveBeenCalledTimes(1);
        expect(logged('web_permission_denied')).toHaveLength(1);
        await advance(5 * 60_000);
        expect(watchPosition).toHaveBeenCalledTimes(1);
        await backToApp();
        denied();
        expect(mockWarning).toHaveBeenCalledTimes(1);
        expect(logged('web_permission_denied')).toHaveLength(1);
    });

    it('permissão liberada: volta a rastrear', async () => {
        await track();
        denied();
        permission.state = 'granted';
        act(() => permissionChanged());
        await advance(100);
        expect(watchPosition).toHaveBeenCalledTimes(2);
    });
});
