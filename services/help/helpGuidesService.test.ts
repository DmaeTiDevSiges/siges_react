const mockFrom = jest.fn();
const mockUpload = jest.fn();
const mockDelete = jest.fn();
jest.mock('../core/supabase', () => ({ supabase: { from: (table: string) => mockFrom(table) } }));
jest.mock('../media/r2Service', () => ({
    r2Service: { uploadFile: (...a: unknown[]) => mockUpload(...a), deleteFile: (...a: unknown[]) => mockDelete(...a) },
}));

import { helpGuidesService } from './helpGuidesService';

const chain = (result: { data?: unknown; error?: unknown }) => {
    const query: any = { then: (ok: any, fail: any) => Promise.resolve({ data: null, error: null, ...result }).then(ok, fail) };
    for (const name of ['select', 'insert', 'update', 'eq', 'order']) query[name] = jest.fn(() => query);
    return query;
};
const pdf = { name: 'novo.pdf', type: 'application/pdf', size: 10 } as File;
const fields = { title: ' Novo ', description: ' d ', topic: ' Visitas ', screens: ['dashboard'], permissionKey: null, isAvailable: true };
const current = { id: '7', filePath: 'companies/0/help-guides', fileName: 'velho.pdf' };

beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockUpload.mockResolvedValue({});
    mockDelete.mockResolvedValue(undefined);
});

it('lê os manuais não excluídos na ordem do cadastro', async () => {
    const query = chain({ data: [{ id: 7, title: 'T', description: 'D', topic: 'A', screens: null, permission_key: null, file_path: 'p', file_name: 'a.pdf', original_file_name: 'o.pdf', file_size_bytes: '10', is_available: true }] });
    mockFrom.mockReturnValue(query);
    expect(await helpGuidesService.getHelpGuides()).toEqual([{ id: '7', title: 'T', description: 'D', topic: 'A', screens: [], permissionKey: null, filePath: 'p', fileName: 'a.pdf', originalFileName: 'o.pdf', fileSizeBytes: 10, isAvailable: true }]);
    expect(query.eq).toHaveBeenCalledWith('is_deleted', false);
    expect(query.order.mock.calls.map((c: unknown[]) => c[0])).toEqual(['order_index', 'title']);
});

it('novo: envia o PDF para a pasta comum e grava o registro', async () => {
    const query = chain({});
    mockFrom.mockReturnValue(query);
    await helpGuidesService.createHelpGuide(fields, pdf);
    const path = mockUpload.mock.calls[0][1];
    expect(path).toMatch(/^companies\/0\/help-guides\/\d+-[a-z0-9]{6}\.pdf$/);
    expect(query.insert).toHaveBeenCalledWith(expect.objectContaining({
        title: 'Novo', description: 'd', topic: 'Visitas', screens: ['dashboard'], permission_key: null,
        file_path: 'companies/0/help-guides', file_name: path.split('/').pop(), original_file_name: 'novo.pdf', file_size_bytes: 10,
    }));
});

it('novo que não gravou: o PDF enviado vai para a lixeira', async () => {
    mockFrom.mockReturnValue(chain({ error: { message: 'negado' } }));
    await expect(helpGuidesService.createHelpGuide(fields, pdf)).rejects.toEqual({ message: 'negado' });
    expect(mockDelete).toHaveBeenCalledWith(mockUpload.mock.calls[0][1]);
});

it('editar sem trocar o PDF não mexe no arquivo', async () => {
    const query = chain({ data: [{ id: 7 }] });
    mockFrom.mockReturnValue(query);
    await helpGuidesService.updateHelpGuide(current, fields);
    expect(mockUpload).not.toHaveBeenCalled();
    expect(mockDelete).not.toHaveBeenCalled();
    expect(query.update.mock.calls[0][0]).not.toHaveProperty('file_name');
});

it('trocar o PDF: grava o novo e só depois manda o antigo para a lixeira', async () => {
    const query = chain({ data: [{ id: 7 }] });
    mockFrom.mockReturnValue(query);
    mockDelete.mockRejectedValue(new Error('rede'));
    await helpGuidesService.updateHelpGuide(current, fields, pdf);
    expect(query.update.mock.calls[0][0].file_name).toBe(mockUpload.mock.calls[0][1].split('/').pop());
    expect(mockDelete).toHaveBeenCalledWith('companies/0/help-guides/velho.pdf');
});

it('troca barrada pelo banco: mantém o antigo e descarta o enviado', async () => {
    mockFrom.mockReturnValue(chain({ data: [] }));
    await expect(helpGuidesService.updateHelpGuide(current, fields, pdf)).rejects.toThrow('sem permissão');
    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(mockDelete).toHaveBeenCalledWith(mockUpload.mock.calls[0][1]);
});

it('excluir: exclusão lógica e PDF na lixeira', async () => {
    const query = chain({ data: [{ id: 7 }] });
    mockFrom.mockReturnValue(query);
    await helpGuidesService.deleteHelpGuide(current);
    expect(query.update).toHaveBeenCalledWith({ is_deleted: true });
    expect(mockDelete).toHaveBeenCalledWith('companies/0/help-guides/velho.pdf');
});
