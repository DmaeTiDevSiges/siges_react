import { HELP_GUIDES } from './helpGuides';

const mockNative = jest.fn(() => false);
jest.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => mockNative() } }));
const mockToast = { error: jest.fn() };
jest.mock('sonner', () => ({ toast: { error: (m: string) => mockToast.error(m) } }));
const mockDownload = jest.fn(async (_blob: Blob, _name: string) => {});
jest.mock('./FileUtils', () => ({ FileUtils: { downloadFile: (b: Blob, n: string) => mockDownload(b, n) } }));

import { openHelpGuide } from './openHelpGuide';

const guide = HELP_GUIDES.find(g => g.id === 'budgets')!;
const open = jest.fn((): unknown => ({}));
const respond = (body: string, ok = true) => {
    const bytes = new TextEncoder().encode(body);
    window.fetch = jest.fn(async () => ({ ok, arrayBuffer: async () => bytes.buffer })) as never;
};
const online = (value: boolean) => Object.defineProperty(navigator, 'onLine', { value, configurable: true });

beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockNative.mockReturnValue(false);
    open.mockReturnValue({});
    window.open = open as never;
    delete (window as any).electronAPI;
    online(true);
    respond('%PDF-1.6 conteudo');
});

it('no navegador abre em outra aba', async () => {
    await openHelpGuide(guide);
    expect(open).toHaveBeenCalledWith('/guides/budgets.pdf', '_blank');
    expect(mockDownload).not.toHaveBeenCalled();
});

it('no navegador, com a aba bloqueada, baixa o arquivo', async () => {
    open.mockReturnValue(null);
    await openHelpGuide(guide);
    expect(mockDownload).toHaveBeenCalledWith(expect.any(Blob), 'SIGES - Orcamentos.pdf');
});

it.each([
    ['celular', () => mockNative.mockReturnValue(true)],
    ['computador (Electron)', () => { (window as any).electronAPI = { isElectron: true }; }],
])('no aplicativo do %s usa o arquivo que veio junto', async (_n, setup) => {
    setup();
    await openHelpGuide(guide);
    expect(window.fetch).toHaveBeenCalledWith('/guides/budgets.pdf');
    expect(mockDownload).toHaveBeenCalledWith(expect.any(Blob), 'SIGES - Orcamentos.pdf');
    expect(open).not.toHaveBeenCalled();
});

it('no aplicativo do celular funciona sem internet', async () => {
    mockNative.mockReturnValue(true);
    online(false);
    await openHelpGuide(guide);
    expect(mockDownload).toHaveBeenCalled();
    expect(mockToast.error).not.toHaveBeenCalled();
});

it('no navegador sem internet, abre se já foi aberto antes', async () => {
    online(false);
    await openHelpGuide(guide);
    expect(open).toHaveBeenCalledWith('/guides/budgets.pdf', '_blank');
});

it('no navegador sem internet e nunca aberto, explica', async () => {
    online(false);
    window.fetch = jest.fn(async () => { throw new Error('offline'); }) as never;
    await openHelpGuide(guide);
    expect(open).not.toHaveBeenCalled();
    expect(mockToast.error).toHaveBeenCalledWith('Sem internet. Conecte-se para abrir este manual pela primeira vez.');
});

it.each([
    ['resposta que não é PDF', () => respond('<!doctype html>')],
    ['arquivo ausente', () => respond('', false)],
])('%s: avisa e não baixa', async (_n, setup) => {
    mockNative.mockReturnValue(true);
    setup();
    await openHelpGuide(guide);
    expect(mockDownload).not.toHaveBeenCalled();
    expect(mockToast.error).toHaveBeenCalledWith('Não foi possível abrir o manual.');
});
