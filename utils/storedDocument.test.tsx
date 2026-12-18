const mockDownload = jest.fn();
const mockSave = jest.fn();
const mockToastError = jest.fn();
jest.mock('../services/media/r2Service', () => ({ r2Service: { downloadFile: (p: string) => mockDownload(p) } }));
jest.mock('./FileUtils', () => ({ FileUtils: { downloadFile: (...a: unknown[]) => mockSave(...a) } }));
jest.mock('sonner', () => ({ toast: { error: (m: string) => mockToastError(m) } }));

import { openStoredDocument, saveStoredDocument } from './storedDocument';

const doc = (name: string) => ({ filePath: 'pasta', fileName: name, originalFileName: `original-${name}` });
const tab = { location: { href: '' }, close: jest.fn() };
const createObjectURL = jest.fn((_blob: Blob) => 'blob:1');

beforeEach(() => {
    jest.clearAllMocks();
    tab.location.href = '';
    mockDownload.mockResolvedValue(new Blob(['x']));
    mockSave.mockResolvedValue(undefined);
    jest.spyOn(window, 'open').mockReturnValue(tab as any);
    jest.spyOn(console, 'error').mockImplementation(() => { });
    Object.assign(URL, { createObjectURL, revokeObjectURL: jest.fn() });
});

describe('storedDocument', () => {
    it.each([['a.pdf', 'application/pdf'], ['a.jpg', 'image/jpeg'], ['a.png', 'image/png']])('abre %s em aba como %s', async (name, type) => {
        await openStoredDocument(doc(name));
        expect(mockDownload).toHaveBeenCalledWith(`pasta/${name}`);
        expect(createObjectURL.mock.calls[0][0].type).toBe(type);
        expect(tab.location.href).toBe('blob:1');
    });

    it.each(['a.docx', 'a.xlsx', 'a.html'])('baixa %s sem abrir aba', async name => {
        await openStoredDocument(doc(name));
        expect(window.open).not.toHaveBeenCalled();
        expect(mockSave).toHaveBeenCalledWith(expect.any(Blob), `original-${name}`);
    });

    it('erro ao abrir fecha a aba e avisa', async () => {
        mockDownload.mockRejectedValue(new Error('rede'));
        await openStoredDocument(doc('a.pdf'));
        expect(tab.close).toHaveBeenCalled();
        expect(mockToastError).toHaveBeenCalledWith('Não foi possível abrir o documento.');
    });

    it('baixar usa o nome original e avisa em caso de erro', async () => {
        await saveStoredDocument(doc('a.pdf'));
        expect(mockSave).toHaveBeenCalledWith(expect.any(Blob), 'original-a.pdf');
        mockDownload.mockRejectedValue(new Error('rede'));
        await saveStoredDocument(doc('a.pdf'));
        expect(mockToastError).toHaveBeenCalledWith('Não foi possível baixar o documento.');
    });
});
