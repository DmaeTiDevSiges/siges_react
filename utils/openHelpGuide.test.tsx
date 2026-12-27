const mockNative = jest.fn(() => false);
jest.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => mockNative() } }));
const mockToastError = jest.fn();
jest.mock('sonner', () => ({ toast: { error: (m: string) => mockToastError(m) } }));
const mockSave = jest.fn();
jest.mock('./FileUtils', () => ({ FileUtils: { downloadFile: (...a: unknown[]) => mockSave(...a) } }));
const mockOpenStored = jest.fn();
jest.mock('./storedDocument', () => ({ openStoredDocument: (d: unknown) => mockOpenStored(d) }));
const mockLoad = jest.fn();
jest.mock('../services/help/helpGuideFiles', () => ({ loadGuide: (g: unknown) => mockLoad(g) }));

import { openHelpGuide } from './openHelpGuide';
import { helpGuide } from './helpGuides.fixture';

const guide = helpGuide({ id: '2', title: 'Orçamentos: Painel de OS\'s' });
const NAME = 'SIGES - Orcamentos Painel de OSs.pdf';
const online = (value: boolean) => Object.defineProperty(navigator, 'onLine', { value, configurable: true });

beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockNative.mockReturnValue(false);
    mockLoad.mockResolvedValue(new Blob(['x']));
    online(true);
});

it('navegador e computador: abre como os outros documentos', async () => {
    await openHelpGuide(guide);
    expect(mockOpenStored).toHaveBeenCalledWith({ filePath: guide.filePath, fileName: guide.fileName, originalFileName: NAME });
    expect(mockLoad).not.toHaveBeenCalled();
});

it('celular: usa a cópia do aparelho, mesmo sem internet', async () => {
    mockNative.mockReturnValue(true);
    online(false);
    await openHelpGuide(guide);
    expect(mockSave).toHaveBeenCalledWith(expect.any(Blob), NAME);
    expect(mockToastError).not.toHaveBeenCalled();
});

it.each([
    [false, 'Sem internet. Este manual ainda não foi baixado neste celular.'],
    [true, 'Não foi possível abrir o manual.'],
])('celular sem a cópia (internet: %s): explica', async (isOnline, message) => {
    mockNative.mockReturnValue(true);
    online(isOnline);
    mockLoad.mockRejectedValue(new Error('rede'));
    await openHelpGuide(guide);
    expect(mockSave).not.toHaveBeenCalled();
    expect(mockToastError).toHaveBeenCalledWith(message);
});
