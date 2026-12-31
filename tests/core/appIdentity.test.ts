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
    it.each(['com.ag.siges', 'br.com.sigesapp'])('%s é pacote antigo (mostra a migração)', async (id) => {
        expect(await isLegacy(id)).toBe(true);
    });

    it('br.com.sigesapp.dmae é o app atual', async () => {
        expect(await isLegacy('br.com.sigesapp.dmae')).toBe(false);
    });
});
