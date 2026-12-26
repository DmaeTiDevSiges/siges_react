const mockFrom = jest.fn();
const mockRpc = jest.fn();
const mockUpload = jest.fn();
const mockDelete = jest.fn();
jest.mock('../core/supabase', () => ({ supabase: { from: (t: string) => mockFrom(t), rpc: (...a: unknown[]) => mockRpc(...a) } }));
jest.mock('../users/usersService', () => ({ usersService: { getCurrentUser: jest.fn().mockResolvedValue({ id: '1', companyId: '7' }) } }));
jest.mock('../media/r2Service', () => ({
    uploadFile: (...a: unknown[]) => mockUpload(...a),
    deleteFile: (...a: unknown[]) => mockDelete(...a),
}));

import { invoicesService } from './invoicesService';
import { suppliersService } from './suppliersService';
import { SupplierTypeConflictError } from '../../utils/suppliers';

const input = { supplierId: '3', number: ' 123 ', series: '1', issuedAt: '2026-12-01', warehouseId: '2', items: [{ materialId: '8', quantity: 2.5, unitPrice: 50 }] };

/** Anexo que a nota tem hoje no banco. */
const mockStoredPath = (path: string | null, error: unknown = null) => {
    const q: any = {};
    q.select = jest.fn(() => q);
    q.eq = jest.fn(() => q);
    q.single = jest.fn().mockResolvedValue({ data: error ? null : { file_path: path }, error });
    mockFrom.mockReturnValue(q);
};

describe('invoicesService', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        mockRpc.mockResolvedValue({ data: 41, error: null });
        mockUpload.mockResolvedValue({ path: 'x' });
        mockDelete.mockResolvedValue(undefined);
        mockStoredPath('materials/invoices/7/1_antiga.pdf');
    });

    it('salva pela RPC com chaves snake_case e número sem espaços', async () => {
        await expect(invoicesService.saveMaterialInvoice(null, input)).resolves.toBe('41');
        expect(mockRpc).toHaveBeenCalledWith('fn_materials_invoice_save', {
            p_id: null,
            p_invoice: {
                supplier_id: 3, number: '123', series: '1', issued_at: '2026-12-01', warehouse_id: 2, file_path: null, file_name: null,
                items: [{ id: null, material_id: 8, quantity: 2.5, unit_price: 50 }],
            },
        });
    });

    it('traduz nota duplicada', async () => {
        mockRpc.mockResolvedValue({ data: null, error: { code: '23505', message: 'duplicate key' } });
        await expect(invoicesService.saveMaterialInvoice(null, input)).rejects.toThrow('Esta nota fiscal já foi registrada para o fornecedor.');
    });

    it('envia o anexo antes e grava caminho e nome', async () => {
        const file = { name: 'nota fiscal.pdf' } as File;
        await invoicesService.saveMaterialInvoice('9', { ...input, file });
        const path = mockUpload.mock.calls[0][1] as string;
        expect(path).toMatch(/^materials\/invoices\/7\/\d+_nota_fiscal\.pdf$/);
        expect(mockRpc.mock.calls[0][1].p_invoice).toMatchObject({ file_path: path, file_name: 'nota fiscal.pdf' });
    });

    it('falha no upload não chama a RPC', async () => {
        mockUpload.mockRejectedValue(new Error('sem rede'));
        await expect(invoicesService.saveMaterialInvoice(null, { ...input, file: { name: 'a.pdf' } as File })).rejects.toThrow('sem rede');
        expect(mockRpc).not.toHaveBeenCalled();
    });

    describe('anexos órfãos', () => {
        const file = { name: 'nova.pdf' } as File;
        const OLD = 'materials/invoices/7/1_antiga.pdf';

        it('troca de anexo apaga o antigo depois de gravar', async () => {
            await invoicesService.saveMaterialInvoice('9', { ...input, file });
            expect(mockDelete.mock.calls).toEqual([[OLD]]);
            expect(mockDelete.mock.invocationCallOrder[0]).toBeGreaterThan(mockRpc.mock.invocationCallOrder[0]);
        });

        it('salvar sem trocar o anexo não apaga nada', async () => {
            await invoicesService.saveMaterialInvoice('9', { ...input, filePath: OLD });
            expect(mockDelete).not.toHaveBeenCalled();
        });

        it('nota nova com anexo não apaga nada', async () => {
            await invoicesService.saveMaterialInvoice(null, { ...input, file });
            expect(mockDelete).not.toHaveBeenCalled();
        });

        it('sem conseguir ler o anexo atual, grava e não apaga nada', async () => {
            mockStoredPath(null, { message: 'falhou' });
            await expect(invoicesService.saveMaterialInvoice('9', { ...input, file })).resolves.toBe('41');
            expect(mockDelete).not.toHaveBeenCalled();
        });

        it('banco recusa a nota: apaga o arquivo recém-enviado e mantém o antigo', async () => {
            mockRpc.mockResolvedValue({ data: null, error: { code: '23505', message: 'duplicate key' } });
            await expect(invoicesService.saveMaterialInvoice('9', { ...input, file })).rejects.toThrow('já foi registrada');
            expect(mockDelete.mock.calls).toEqual([[mockUpload.mock.calls[0][1]]]);
        });

        it('sem resposta do banco não apaga o enviado, pois a nota pode ter sido gravada', async () => {
            mockRpc.mockResolvedValue({ data: null, error: { code: '', message: 'Failed to fetch' } });
            await expect(invoicesService.saveMaterialInvoice(null, { ...input, file })).rejects.toThrow('Failed to fetch');
            expect(mockDelete).not.toHaveBeenCalled();
        });

        it('falha ao apagar não muda o resultado do salvamento', async () => {
            mockDelete.mockRejectedValue(new Error('r2 fora'));
            await expect(invoicesService.saveMaterialInvoice('9', { ...input, file })).resolves.toBe('41');
            mockRpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'Nota inválida.' } });
            await expect(invoicesService.saveMaterialInvoice('9', { ...input, file })).rejects.toThrow('Nota inválida.');
        });
    });

    it('grava documento do fornecedor só com dígitos', async () => {
        const q: any = {};
        q.insert = jest.fn(() => q);
        q.select = jest.fn(() => q);
        q.single = jest.fn().mockResolvedValue({ data: { id: 3, provider_company_id: 7, name: 'Sul', document: '12345678000195' }, error: null });
        mockFrom.mockReturnValue(q);
        const saved = await suppliersService.saveSupplier({ name: ' Sul ', document: '12.345.678/0001-95' });
        expect(q.insert.mock.calls[0][0]).toMatchObject({ provider_company_id: 7, name: 'Sul', document: '12345678000195' });
        expect(saved).toMatchObject({ id: '3', name: 'Sul' });
    });

    it('recusa fornecedor sem CNPJ/CPF válido', async () => {
        await expect(suppliersService.saveSupplier({ name: 'Sul', document: '123' })).rejects.toThrow('Informe um CNPJ ou CPF válido.');
        expect(mockFrom).not.toHaveBeenCalled();
    });

    it('sem lançamentos não consulta as origens', async () => {
        await expect(invoicesService.getLaunchOrigins([])).resolves.toEqual([]);
        expect(mockFrom).not.toHaveBeenCalled();
        expect(mockRpc).not.toHaveBeenCalled();
    });
});

describe('invoicesService.getMaterialStatement', () => {
    it('traz a máscara da visita, o ativo da visita e o código do ativo', async () => {
        mockFrom.mockReset();
        const data: Record<string, unknown[]> = {
            materials_invoices_items: [],
            orders_visits_assets_materials_lots: [{ quantity: 2, unit_price: 55.9, created_at: '2026-12-04', item: { invoice: { number: '123', warehouse_id: 2 } }, launch: { ov_id: 2950, ova_id: 900 } }],
            v_orders_visits_assets: [{ id: 900, ov_mask: '2345.1.2026.03', code: 'BB-01', description: 'Bomba' }],
        };
        mockFrom.mockImplementation((t: string) => {
            const q: any = { then: (ok: any) => Promise.resolve({ data: data[t], error: null }).then(ok) };
            for (const n of ['select', 'eq', 'in']) q[n] = jest.fn(() => q);
            return q;
        });
        const [use] = await invoicesService.getMaterialStatement('8');
        expect(use).toMatchObject({ ovaId: '900', visitMask: '2345.1.2026.03', assetCode: 'BB-01', assetDescription: 'Bomba', warehouseId: '2' });
    });
});

describe('invoicesService.getStockPendings', () => {
    const setup = (visitAssets: unknown[]) => {
        mockFrom.mockReset();
        const data: Record<string, unknown[]> = {
            orders_visits_assets_materials: [{ id: 4, material_id: 8, ov_id: 2950, ova_id: 900, created_at: '2026-12-04', stock_pending_qty: 3, material: { description: 'Rolamento' } }],
            v_orders_visits_assets: visitAssets,
        };
        mockFrom.mockImplementation((t: string) => {
            const q: any = { then: (ok: any) => Promise.resolve({ data: data[t], error: null }).then(ok) };
            for (const n of ['select', 'eq', 'in', 'gt', 'order']) q[n] = jest.fn(() => q);
            return q;
        });
    };

    it('traz a máscara da visita e o ativo para abrir', async () => {
        setup([{ id: 900, ov_mask: '2345.1.2026.03', code: 'BB-01', description: 'Bomba' }]);
        const [pending] = await invoicesService.getStockPendings();
        expect(pending).toMatchObject({ ovamId: '4', visitId: '2950', ovaId: '900', visitMask: '2345.1.2026.03', assetCode: 'BB-01', assetDescription: 'Bomba', quantity: 3 });
    });

    it('sem a máscara, a pendência continua na lista', async () => {
        setup([]);
        const [pending] = await invoicesService.getStockPendings();
        expect(pending).toMatchObject({ visitId: '2950', visitMask: undefined });
    });
});

describe('invoicesService — notas depois de ajustes', () => {
    const chain = (data: unknown) => {
        const q: any = { then: (ok: any) => Promise.resolve({ data, error: null }).then(ok) };
        for (const n of ['select', 'eq', 'in', 'order']) q[n] = jest.fn(() => q);
        return q;
    };

    it('lote criado a partir do saldo inicial aparece como "Saldo inicial", não como "NF" vazia', async () => {
        mockRpc.mockReset();
        mockRpc.mockResolvedValue({ data: [{ ovam_id: 4, quantity: 1, unit_price: 5, invoice_id: 1, number: 'SALDO INICIAL', is_opening: false, supplier_name: null, can_open: true }], error: null });
        const [origin] = await invoicesService.getLaunchOrigins(['4']);
        expect(origin.invoiceNumber).toBe('Saldo inicial');
    });

    it('a origem leva o id da nota, menos quando é ajuste interno', async () => {
        mockRpc.mockReset();
        mockRpc.mockResolvedValue({ data: [
            { ovam_id: 4, quantity: 1, unit_price: 5, invoice_id: 9, number: '123', is_adjustment: false, can_open: true },
            { ovam_id: 4, quantity: 1, unit_price: 5, invoice_id: 10, number: 'AJUSTE', is_adjustment: true, can_open: true },
        ], error: null });
        const origins = await invoicesService.getLaunchOrigins(['4']);
        expect(mockRpc).toHaveBeenCalledWith('fn_launch_origins', { p_ovam_ids: [4] });
        expect(origins.map(x => x.invoiceId)).toEqual(['9', undefined]);
    });

    it('sem permissão de ver notas: a origem aparece com o link para abrir a nota', async () => {
        mockRpc.mockReset();
        mockRpc.mockResolvedValue({ data: [
            { ovam_id: 4, quantity: 0.1, unit_price: 108.75, invoice_id: 9, number: '175777', is_adjustment: false, supplier_name: 'Brasil dos Parafusos', can_open: false },
        ], error: null });
        const [origin] = await invoicesService.getLaunchOrigins(['4']);
        expect(origin).toEqual({ ovamId: '4', invoiceId: '9', invoiceNumber: '175777', supplierName: 'Brasil dos Parafusos', quantity: 0.1, unitPrice: 108.75 });
    });

    it('com id, busca só aquela nota', async () => {
        mockFrom.mockReset();
        const q = chain([]);
        mockFrom.mockReturnValue(q);
        await invoicesService.getMaterialInvoices('9');
        expect(q.eq).toHaveBeenCalledWith('id', 9);
    });

    it('saldo movido por correção de preço não conta como usado na nota de origem', async () => {
        mockFrom.mockReset();
        const invoices = [{ id: 1, provider_company_id: 7, supplier_id: 3, number: '123', series: '', issued_at: '2026-12-01', warehouse_id: 2, status: 'finalized',
            items: [{ id: 10, material_id: 8, quantity: 10, unit_price: 50, balance: 0, replaced_by_item_id: 20 }] }];
        const adjusted = [{ id: 20, balance: 0, replaced_by_item_id: 30 }, { id: 30, balance: 8, replaced_by_item_id: null }];
        mockFrom.mockImplementation((t: string) => chain(t === 'materials_invoices' ? invoices : adjusted));
        const [invoice] = await invoicesService.getMaterialInvoices();
        expect(invoice.items[0]).toMatchObject({ balance: 8, isAdjusted: true });
    });
});

describe('suppliersService — tipo', () => {
    const query = (result: unknown) => {
        const q: any = { then: (ok: any) => Promise.resolve(result).then(ok) };
        for (const n of ['insert', 'update', 'select', 'eq', 'neq', 'single']) q[n] = jest.fn(() => q);
        return q;
    };
    const data = { name: 'Sul', document: '11222333000181', supplierType: 'service' as const };
    beforeEach(() => { mockFrom.mockReset(); mockRpc.mockReset(); });

    it('grava o tipo', async () => {
        const q = query({ data: { id: 3, name: 'Sul', supplier_type: 'service' }, error: null });
        mockFrom.mockReturnValue(q);
        const saved = await suppliersService.saveSupplier(data);
        expect(q.insert.mock.calls[0][0]).toMatchObject({ supplier_type: 'service' });
        expect(saved.supplierType).toBe('service');
    });

    it('CNPJ repetido com outro tipo vira conflito com o cadastro existente', async () => {
        mockFrom.mockReturnValue(query({ data: null, error: { code: '23505', message: 'dup' } }));
        mockRpc.mockResolvedValue({ data: [{ id: 3, name: 'Sul Ltda' }], error: null });
        const error = await suppliersService.saveSupplier(data).catch(e => e);
        expect(error).toBeInstanceOf(SupplierTypeConflictError);
        expect(error).toMatchObject({ supplierId: '3', supplierName: 'Sul Ltda' });
        expect(mockRpc).toHaveBeenCalledWith('fn_supplier_type_conflict', { p_company_id: 7, p_document: '11222333000181', p_type: 'service' });
    });

    it('CNPJ repetido com o mesmo tipo mantém a mensagem', async () => {
        mockFrom.mockReturnValue(query({ data: null, error: { code: '23505', message: 'dup' } }));
        mockRpc.mockResolvedValue({ data: [], error: null });
        await expect(suppliersService.saveSupplier(data)).rejects.toThrow('Já existe um fornecedor com este CNPJ/CPF.');
    });

    it('usar para ambos devolve o cadastro atualizado', async () => {
        mockRpc.mockResolvedValue({ data: null, error: null });
        mockFrom.mockReturnValue(query({ data: { id: 3, name: 'Sul Ltda', supplier_type: 'both' }, error: null }));
        await expect(suppliersService.addSupplierType('3', 'service')).resolves.toMatchObject({ id: '3', supplierType: 'both' });
        expect(mockRpc).toHaveBeenCalledWith('fn_supplier_add_type', { p_id: 3, p_type: 'service' });
    });

    it('conta NFs de material e de serviço', async () => {
        mockFrom.mockImplementation((t: string) => query({ count: t === 'services_invoices' ? 2 : 1, error: null }));
        await expect(suppliersService.countSupplierInvoices('3')).resolves.toBe(3);
    });
});

describe('invoicesService.getLaunchInvoice', () => {
    it('lê a nota pela função e usa o saldo do fim da cadeia de correções', async () => {
        mockRpc.mockReset();
        mockRpc.mockResolvedValue({ data: {
            id: 5, provider_company_id: 7, supplier_id: 3, number: '175777', series: '1', issued_at: '2026-12-01', warehouse_id: 2,
            is_opening: false, status: 'finalized', file_path: 'nf/a.pdf', file_name: 'a.pdf',
            supplier: { name: 'Sul' }, warehouse: { description: 'Central' },
            items: [
                { id: 1, material_id: 8, quantity: 10, unit_price: 50, balance: 2, material: { code: 'X', description: 'Rolamento', unit: 'UN' }, adjustments: [] },
                { id: 2, material_id: 9, quantity: 10, unit_price: 5, balance: 0, replaced_by_item_id: 30, final_balance: 4, adjustments: [{ adjustment_id: 1 }] },
            ],
        }, error: null });
        const invoice = await invoicesService.getLaunchInvoice('5');
        expect(mockRpc).toHaveBeenCalledWith('fn_launch_invoice', { p_id: 5 });
        expect(invoice).toMatchObject({ id: '5', supplierName: 'Sul', warehouseName: 'Central', filePath: 'nf/a.pdf' });
        expect(invoice!.items.map(i => [i.balance, i.isAdjusted])).toEqual([[2, false], [4, true]]);
    });

    it('nota que não é origem de lançamento: null', async () => {
        mockRpc.mockReset();
        mockRpc.mockResolvedValue({ data: null, error: null });
        await expect(invoicesService.getLaunchInvoice('5')).resolves.toBeNull();
    });
});
