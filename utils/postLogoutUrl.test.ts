const mockIsNative = jest.fn();
jest.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => mockIsNative() } }));

import { getPostLogoutUrl } from './postLogoutUrl';

describe('getPostLogoutUrl', () => {
    const g = globalThis as unknown as { window?: Record<string, unknown> };
    beforeEach(() => { g.window = {}; mockIsNative.mockReturnValue(false); });
    afterAll(() => { delete g.window; });

    it('no navegador vai para a landing', () => {
        expect(getPostLogoutUrl()).toBe('/about.html');
    });

    it('no app Android/iOS volta para a raiz (login do app)', () => {
        mockIsNative.mockReturnValue(true);
        expect(getPostLogoutUrl()).toBe('/');
    });

    it('no desktop (Electron) volta para a raiz', () => {
        g.window = { electronAPI: { isElectron: true } };
        expect(getPostLogoutUrl()).toBe('/');
    });
});
