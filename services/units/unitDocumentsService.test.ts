const mockFrom = jest.fn();
const mockUpload = jest.fn();
const mockDelete = jest.fn();

jest.mock('../core/supabase', () => ({ supabase: { from: (table: string) => mockFrom(table) } }));
jest.mock('../media/r2Service', () => ({
    r2Service: { uploadFile: (...a: unknown[]) => mockUpload(...a), deleteFile: (...a: unknown[]) => mockDelete(...a) },
}));

import { unitDocumentsService } from './unitDocumentsService';

/** Consulta encadeável que resolve no resultado dado. */
const chain = (result: { data?: unknown; error?: unknown }) => {
    const query: any = { then: (ok: any, fail: any) => Promise.resolve({ data: null, error: null, ...result }).then(ok, fail) };
    for (const name of ['select', 'insert', 'update', 'eq', 'order', 'single']) query[name] = jest.fn(() => query);
    return query;
};

const tables = (map: Record<string, any>) => mockFrom.mockImplementation((table: string) => map[table]);

const pdf = { name: 'laudo.pdf', type: 'application/pdf', size: 10 } as File;
const fields = { typeId: '2', title: ' Laudo SPDA ', documentDate: '2026-01-10', expiresAt: '' };

beforeEach(() => {
    jest.clearAllMocks();
    mockUpload.mockResolvedValue({});
});

describe('unitDocumentsService — leitura', () => {
    it('mapeia o documento e ignora excluídos', async () => {
        const query = chain({
            data: [{
                id: 5, unit_id: 9, type_id: 2, cfg_units_documents_types: { description: 'Laudo' }, title: 'SPDA',
                document_date: '2026-01-10', expires_at: null, file_path: 'pasta', file_name: 'a.pdf',
                original_file_name: 'laudo.pdf', file_size_bytes: 10, created_at: '2026-01-11T08:00:00',
            }],
        });
        tables({ units_documents: query });
        const [doc] = await unitDocumentsService.getUnitDocuments('9');
        expect(doc).toMatchObject({ id: '5', unitId: '9', typeId: '2', typeDescription: 'Laudo', filePath: 'pasta', fileName: 'a.pdf', fileSizeBytes: 10 });
        expect(doc.expiresAt).toBeUndefined();
        expect(query.eq).toHaveBeenCalledWith('unit_id', '9');
        expect(query.eq).toHaveBeenCalledWith('is_deleted', false);
        expect(query.select.mock.calls[0][0]).not.toContain('!inner');
    });
});

describe('unitDocumentsService — envio', () => {
    it('envia para o caminho da empresa e da unidade e grava o registro', async () => {
        const docs = chain({});
        tables({ units: chain({ data: { company_id: 3 } }), units_documents: docs });
        await unitDocumentsService.uploadUnitDocument('9', fields, pdf);
        const path = mockUpload.mock.calls[0][1] as string;
        expect(path).toMatch(/^companies\/3\/units\/9\/documents\/\d+-[a-z0-9]{6}\.pdf$/);
        expect(docs.insert).toHaveBeenCalledWith({
            unit_id: 9, type_id: 2, title: 'Laudo SPDA', document_date: '2026-01-10', expires_at: null,
            file_path: 'companies/3/units/9/documents', file_name: path.split('/').pop(),
            original_file_name: 'laudo.pdf', file_size_bytes: 10,
        });
    });

    it('unidade sem empresa não envia', async () => {
        tables({ units: chain({ data: { company_id: null } }) });
        await expect(unitDocumentsService.uploadUnitDocument('9', fields, pdf)).rejects.toThrow('Unidade sem empresa cadastrada.');
        expect(mockUpload).not.toHaveBeenCalled();
    });

    it('não insere se o envio falhar', async () => {
        const docs = chain({});
        tables({ units: chain({ data: { company_id: 3 } }), units_documents: docs });
        mockUpload.mockRejectedValue(new Error('rede'));
        await expect(unitDocumentsService.uploadUnitDocument('9', fields, pdf)).rejects.toThrow('rede');
        expect(docs.insert).not.toHaveBeenCalled();
    });

    it('insert falhou: erro sobe e nada é apagado', async () => {
        const error = { message: 'sem permissão' };
        tables({ units: chain({ data: { company_id: 3 } }), units_documents: chain({ error }) });
        await expect(unitDocumentsService.uploadUnitDocument('9', fields, pdf)).rejects.toBe(error);
        expect(mockDelete).not.toHaveBeenCalled();
    });
});

describe('unitDocumentsService — alterações', () => {
    it('exclusão que não casa linha é erro', async () => {
        const query = chain({ data: [] });
        tables({ units_documents: query });
        await expect(unitDocumentsService.deleteUnitDocument('5')).rejects.toThrow('Nada foi alterado');
        expect(query.update).toHaveBeenCalledWith({ is_deleted: true });
    });

    it('edição não envia dados do arquivo', async () => {
        const query = chain({ data: [{ id: 5 }] });
        tables({ units_documents: query });
        await unitDocumentsService.updateUnitDocument('5', fields);
        expect(query.update).toHaveBeenCalledWith({ type_id: 2, title: 'Laudo SPDA', document_date: '2026-01-10', expires_at: null });
    });

    it('descrição de tipo repetida vira mensagem clara', async () => {
        tables({ cfg_units_documents_types: chain({ error: { code: '23505' } }) });
        await expect(unitDocumentsService.createUnitDocumentType('Laudo')).rejects.toThrow('Já existe um tipo com essa descrição.');
    });

    it('lista os tipos não excluídos', async () => {
        const query = chain({ data: [{ id: 1, description: 'Planta', is_deleted: false }] });
        tables({ cfg_units_documents_types: query });
        expect(await unitDocumentsService.getUnitDocumentTypes()).toEqual([{ id: '1', description: 'Planta', isDeleted: false }]);
        expect(query.eq).toHaveBeenCalledWith('is_deleted', false);
    });
});
