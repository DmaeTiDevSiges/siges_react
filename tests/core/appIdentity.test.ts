const mockGetInfo = jest.fn();
jest.mock('@capacitor/core', () => ({
    Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' },
}));
jest.mock('@capacitor/app', () => ({ App: { getInfo: mockGetInfo } }));

const isLegacy = async (id: string): Promise<boolean> => {
    jest.resetModules();
    mockGetInfo.mockResolvedValue({ id });
    return require('../../services/core/appIdentityService').isLegacyAppPackage();
};

describe('identidade do app Android', () => {
    it('com.ag.siges é pacote antigo (mostra a migração)', async () => {
        expect(await isLegacy('com.ag.siges')).toBe(true);
    });

    it('br.com.sigesapp é o app atual', async () => {
        expect(await isLegacy('br.com.sigesapp')).toBe(false);
    });
});
