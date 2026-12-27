const mockFiles = new Map<string, string>();
jest.mock('@capacitor/filesystem', () => ({
    Directory: { Data: 'DATA' },
    Filesystem: {
        readdir: async () => { if (!mockFiles.size) throw new Error('sem pasta'); return { files: [...mockFiles.keys()].map(k => ({ name: k.split('/').pop() })) }; },
        writeFile: async ({ path, data }: any) => { mockFiles.set(path, data); },
        rename: async ({ from, to }: any) => { mockFiles.set(to, mockFiles.get(from)!); mockFiles.delete(from); },
        readFile: async ({ path }: any) => { if (!mockFiles.has(path)) throw new Error('ausente'); return { data: mockFiles.get(path) }; },
        deleteFile: async ({ path }: any) => { mockFiles.delete(path); },
    },
}));
const mockDownload = jest.fn();
jest.mock('../media/r2Service', () => ({ r2Service: { downloadFile: (p: string) => mockDownload(p) } }));
jest.mock('../../utils/FileUtils', () => ({ FileUtils: { blobToBase64: async (b: Blob) => Buffer.from(await b.arrayBuffer()).toString('base64') } }));

import { downloadMissingGuides, listSavedGuides, loadGuide } from './helpGuideFiles';
import { helpGuide } from '../../utils/helpGuides.fixture';

const guides = [helpGuide({ id: 'a' }), helpGuide({ id: 'b' })];
const names = () => [...mockFiles.keys()].sort();

beforeEach(() => { mockFiles.clear(); mockDownload.mockReset().mockImplementation(async (p: string) => new Blob([p])); });

it('baixa o que falta, uma vez só', async () => {
    await downloadMissingGuides(guides);
    expect(names()).toEqual(['help-guides/a.pdf', 'help-guides/b.pdf']);
    await downloadMissingGuides(guides);
    expect(mockDownload).toHaveBeenCalledTimes(2);
    expect(await listSavedGuides()).toEqual(['a.pdf', 'b.pdf']);
});

it('manual trocado: baixa o novo e apaga o antigo', async () => {
    await downloadMissingGuides(guides);
    await downloadMissingGuides([guides[0], { ...guides[1], fileName: 'b2.pdf' }]);
    expect(mockDownload).toHaveBeenCalledTimes(3);
    expect(names()).toEqual(['help-guides/a.pdf', 'help-guides/b2.pdf']);
});

it('falha em um não impede os outros nem deixa arquivo pela metade', async () => {
    mockDownload.mockImplementation(async (p: string) => { if (p.endsWith('a.pdf')) throw new Error('rede'); return new Blob(['x']); });
    expect(await downloadMissingGuides(guides)).toBe(1);
    expect(names()).toEqual(['help-guides/b.pdf']);
});

it('chamadas ao mesmo tempo compartilham o download', async () => {
    await Promise.all([downloadMissingGuides(guides), downloadMissingGuides(guides)]);
    expect(mockDownload).toHaveBeenCalledTimes(2);
});

it('abrir usa a cópia do aparelho; sem ela, baixa e guarda', async () => {
    expect(await (await loadGuide(guides[0])).text()).toBe('companies/0/help-guides/a.pdf');
    expect(names()).toEqual(['help-guides/a.pdf']);
    mockDownload.mockRejectedValue(new Error('sem internet'));
    const blob = await loadGuide(guides[0]);
    expect(blob.type).toBe('application/pdf');
    expect(await blob.text()).toBe('companies/0/help-guides/a.pdf');
});
