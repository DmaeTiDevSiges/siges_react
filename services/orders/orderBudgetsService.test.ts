const mockFrom = jest.fn();
const mockRpc = jest.fn();
const mockUpload = jest.fn();
const mockTrash = jest.fn();

jest.mock('../core/supabase', () => ({
    supabase: { from: (table: string) => mockFrom(table), rpc: (...a: unknown[]) => mockRpc(...a) },
}));
jest.mock('../media/r2Service', () => ({
    r2Service: { uploadFile: (...a: unknown[]) => mockUpload(...a), trashFiles: (...a: unknown[]) => mockTrash(...a) },
}));

import { orderBudgetsService } from './orderBudgetsService';

/** Consulta encadeável que resolve no resultado dado. */
const chain = (result: { data?: unknown; error?: unknown }) => {
    const query: any = { then: (ok: any, fail: any) => Promise.resolve({ data: null, error: null, ...result }).then(ok, fail) };
    for (const name of ['select', 'insert', 'update', 'eq', 'neq', 'in', 'order', 'single']) query[name] = jest.fn(() => query);
    return query;
};
const tables = (map: Record<string, any>) => mockFrom.mockImplementation((table: string) => map[table]);

const row = (extra: Record<string, unknown> = {}) => ({
    id: 4, order_id: 9, company_id: 3, cfg_companies: { description: 'Empresa X' }, description: 'Bomba', number: null,
    budget_date: '2026-12-17', expires_at: null, notes: null, status: 'waiting',
    initial_services: '7000.00', initial_materials: '3000.00', initial_vehicles: '0.00',
    final_services: null, final_materials: null, final_vehicles: null, decision_comments: null,
    submitted_at: '2026-12-17T10:00:00', submitted: { name_short: 'Ana' }, decided_at: null, decided: null,
    orders_budgets_documents: [], ...extra,
});
const fields = {
    description: ' Bomba ', number: ' ', budgetDate: '2026-12-17', expiresAt: '', notes: '',
    initial: { services: 7000, materials: 3000, vehicles: 0 },
};
const columns = {
    description: 'Bomba', number: null, budget_date: '2026-12-17', expires_at: null, notes: null,
    initial_services: 7000, initial_materials: 3000, initial_vehicles: 0,
};
const budget = { id: '4', orderId: '9', companyId: '3' };
const sheet = { name: 'Planilha_de custos.XLSX', type: '', size: 10 } as File;

beforeEach(() => {
    jest.clearAllMocks();
    mockUpload.mockResolvedValue({});
    mockTrash.mockResolvedValue(undefined);
    mockRpc.mockResolvedValue({ data: null, error: null });
});

describe('leitura', () => {
    it('filtra a OS e os excluídos, do mais novo ao mais antigo', async () => {
        const query = chain({ data: [row()] });
        tables({ orders_budgets: query });
        const [item] = await orderBudgetsService.getOrderBudgets('9');
        expect(query.eq).toHaveBeenCalledWith('order_id', '9');
        expect(query.eq).toHaveBeenCalledWith('is_deleted', false);
        expect(query.order).toHaveBeenCalledWith('id', { ascending: false });
        expect(item).toMatchObject({
            id: '4', orderId: '9', companyId: '3', companyDescription: 'Empresa X', number: '', notes: '', status: 'waiting',
            initial: { services: 7000, materials: 3000, vehicles: 0 }, final: null, finalSource: null, submittedBy: 'Ana', decisionComments: '',
        });
        expect(item.decidedBy).toBeUndefined();
    });

    it('converte os valores finais e descarta documentos excluídos', async () => {
        const doc = (id: number, is_deleted: boolean, stage = 'initial') =>
            ({ id, title: 'p', file_path: 'pasta', file_name: 'a.pdf', original_file_name: 'p.pdf', file_size_bytes: '10', is_deleted, stage });
        tables({
            orders_budgets: chain({
                data: [row({
                    status: 'approved', final_services: '6000.00', final_materials: '2500.00', final_vehicles: '0.00',
                    final_source: 'new', orders_budgets_documents: [doc(2, false), doc(1, true), doc(3, false, 'final')],
                })],
            }),
        });
        const [item] = await orderBudgetsService.getOrderBudgets('9');
        expect(item.final).toEqual({ services: 6000, materials: 2500, vehicles: 0 });
        expect(item.finalSource).toBe('new');
        expect(item.documents).toEqual([
            { id: '2', title: 'p', filePath: 'pasta', fileName: 'a.pdf', originalFileName: 'p.pdf', fileSizeBytes: 10, stage: 'initial' },
            { id: '3', title: 'p', filePath: 'pasta', fileName: 'a.pdf', originalFileName: 'p.pdf', fileSizeBytes: 10, stage: 'final' },
        ]);
    });
});

describe('rascunho', () => {
    it('cria só com as colunas liberadas e devolve a empresa definida pelo banco', async () => {
        const query = chain({ data: { id: 4, order_id: 9, company_id: 3 } });
        tables({ orders_budgets: query });
        await expect(orderBudgetsService.createOrderBudget('9', fields)).resolves.toEqual(budget);
        expect(query.insert).toHaveBeenCalledWith({ order_id: 9, ...columns });
    });

    it('atualiza os campos', async () => {
        const query = chain({ data: [{ id: 4 }] });
        tables({ orders_budgets: query });
        await orderBudgetsService.updateOrderBudget('4', fields);
        expect(query.update).toHaveBeenCalledWith(columns);
    });

    it('alteração que não casa linha é erro', async () => {
        tables({ orders_budgets: chain({ data: [] }), orders_budgets_documents: chain({ data: [] }) });
        const message = 'Nada foi alterado: o orçamento já foi enviado ou você não tem permissão.';
        await expect(orderBudgetsService.updateOrderBudget('4', fields)).rejects.toThrow(message);
        await expect(orderBudgetsService.deleteOrderBudget('4')).rejects.toThrow(message);
        await expect(orderBudgetsService.deleteOrderBudgetDocument('2')).rejects.toThrow(message);
    });
});

describe('anexos', () => {
    it('envia para a pasta do orçamento e grava o registro', async () => {
        const docs = chain({});
        tables({ orders_budgets_documents: docs });
        await orderBudgetsService.uploadOrderBudgetDocument(budget, sheet);
        const path = mockUpload.mock.calls[0][1] as string;
        expect(path).toMatch(/^companies\/3\/orders\/9\/budgets\/4\/\d+-[a-z0-9]{6}\.xlsx$/);
        expect(docs.insert).toHaveBeenCalledWith({
            budget_id: 4, title: 'Planilha de custos', file_path: 'companies/3/orders/9/budgets/4', file_name: path.split('/').pop(),
            original_file_name: 'Planilha_de custos.XLSX', file_size_bytes: 10,
        });
    });

    it('não grava o registro se o envio falhar', async () => {
        const docs = chain({});
        tables({ orders_budgets_documents: docs });
        mockUpload.mockRejectedValue(new Error('rede'));
        await expect(orderBudgetsService.uploadOrderBudgetDocument(budget, sheet)).rejects.toThrow('rede');
        expect(docs.insert).not.toHaveBeenCalled();
    });

    it('nome só com separadores usa o nome do arquivo como título', async () => {
        const docs = chain({});
        tables({ orders_budgets_documents: docs });
        await orderBudgetsService.uploadOrderBudgetDocument(budget, { ...sheet, name: '___.pdf' } as File);
        expect(docs.insert).toHaveBeenCalledWith(expect.objectContaining({ title: '___.pdf' }));
    });
});

describe('passagens de situação', () => {
    it('chama as funções do banco', async () => {
        await orderBudgetsService.submitOrderBudget('4');
        await orderBudgetsService.approveOrderBudget(budget,
            { source: 'initial', final: { services: 7000, materials: 3000, vehicles: 0 }, comments: '', files: [sheet] });
        await orderBudgetsService.rejectOrderBudget('4', 'caro');
        expect(mockRpc.mock.calls).toEqual([
            ['fn_order_budget_submit', { p_budget_id: 4 }],
            ['fn_order_budget_approve', {
                p_budget_id: 4, p_source: 'initial', p_services: 7000, p_materials: 3000, p_vehicles: 0, p_comments: '', p_documents: [],
            }],
            ['fn_order_budget_reject', { p_budget_id: 4, p_comments: 'caro' }],
        ]);
        expect(mockUpload).not.toHaveBeenCalled();
    });

    it('novo orçamento: envia os arquivos e passa os registros para a função', async () => {
        const progress = jest.fn();
        mockUpload.mockImplementation(async (_file: File, _path: string, onProgress?: (p: number) => void) => onProgress?.(50));
        await orderBudgetsService.approveOrderBudget(budget,
            { source: 'new', final: { services: 6000, materials: 2500, vehicles: 0 }, comments: 'desconto', files: [sheet] }, progress);
        const path = mockUpload.mock.calls[0][1] as string;
        expect(path).toMatch(/^companies\/3\/orders\/9\/budgets\/4\/\d+-[a-z0-9]{6}\.xlsx$/);
        expect(progress).toHaveBeenCalledWith(0, 1, 50);
        expect(mockRpc).toHaveBeenCalledWith('fn_order_budget_approve', {
            p_budget_id: 4, p_source: 'new', p_services: 6000, p_materials: 2500, p_vehicles: 0, p_comments: 'desconto',
            p_documents: [{
                title: 'Planilha de custos', file_name: path.split('/').pop(), original_file_name: 'Planilha_de custos.XLSX', file_size_bytes: 10,
            }],
        });
    });

    it('novo orçamento: falha no envio não aprova', async () => {
        mockUpload.mockRejectedValue(new Error('rede'));
        await expect(orderBudgetsService.approveOrderBudget(budget,
            { source: 'new', final: { services: 1, materials: 0, vehicles: 0 }, comments: '', files: [sheet] })).rejects.toThrow('rede');
        expect(mockRpc).not.toHaveBeenCalled();
    });

    it('orçamento final em análise: envia os arquivos e chama a função', async () => {
        await orderBudgetsService.proposeOrderBudgetFinal(budget,
            { final: { services: 5000, materials: 0, vehicles: 0 }, files: [sheet], removeDocumentIds: ['9'] });
        const path = mockUpload.mock.calls[0][1] as string;
        expect(mockRpc).toHaveBeenCalledWith('fn_order_budget_propose_final', {
            p_budget_id: 4, p_services: 5000, p_materials: 0, p_vehicles: 0, p_remove_document_ids: [9],
            p_documents: [{ title: 'Planilha de custos', file_name: path.split('/').pop(), original_file_name: 'Planilha_de custos.XLSX', file_size_bytes: 10 }],
        });
    });

    it('em análise com final proposto, o final já vem na leitura', async () => {
        tables({ orders_budgets: chain({ data: [row({ final_services: '5000.00', final_materials: '0.00', final_vehicles: '0.00' })] }) });
        const [item] = await orderBudgetsService.getOrderBudgets('9');
        expect(item).toMatchObject({ status: 'waiting', final: { services: 5000, materials: 0, vehicles: 0 }, finalSource: null });
    });

    it('reenvia o rejeitado para análise', async () => {
        mockRpc.mockResolvedValue({ data: null, error: null });
        await orderBudgetsService.resubmitOrderBudget('4');
        expect(mockRpc).toHaveBeenCalledWith('fn_order_budget_resubmit', { p_budget_id: 4 });
    });

    it('cancela o rejeitado com a observação', async () => {
        mockRpc.mockResolvedValue({ data: null, error: null });
        await orderBudgetsService.cancelOrderBudget('4', 'sem acordo');
        expect(mockRpc).toHaveBeenCalledWith('fn_order_budget_cancel', { p_budget_id: 4, p_comments: 'sem acordo' });
    });

    it('notifica os gestores e devolve quantos receberam', async () => {
        mockRpc.mockResolvedValue({ data: 3, error: null });
        await expect(orderBudgetsService.notifyOrderBudgetFinalChange('4')).resolves.toBe(3);
        expect(mockRpc).toHaveBeenCalledWith('fn_order_budget_notify_final_change', { p_budget_id: 4 });
    });

    it('erro do banco sobe com a mensagem', async () => {
        mockRpc.mockResolvedValue({ data: null, error: { message: 'Este orçamento já foi decidido.' } });
        await expect(orderBudgetsService.rejectOrderBudget('4', 'x')).rejects.toMatchObject({ message: 'Este orçamento já foi decidido.' });
    });
});

describe('empresa do orçamento', () => {
    it('é a prestadora da OS', async () => {
        const orders = chain({ data: { provider_company_id: 3 } });
        const companies = chain({ data: { description: 'Empresa X' } });
        tables({ orders, cfg_companies: companies });
        await expect(orderBudgetsService.getOrderBudgetCompany('9')).resolves.toEqual({ id: '3', name: 'Empresa X' });
        expect(orders.eq).toHaveBeenCalledWith('id', '9');
        expect(companies.eq).toHaveBeenCalledWith('id', 3);
    });

    it('OS sem prestadora devolve null; erro sobe', async () => {
        tables({ orders: chain({ data: { provider_company_id: null } }) });
        await expect(orderBudgetsService.getOrderBudgetCompany('9')).resolves.toBeNull();
        tables({ orders: chain({ error: { message: 'x' } }) });
        await expect(orderBudgetsService.getOrderBudgetCompany('9')).rejects.toMatchObject({ message: 'x' });
    });
});

describe('visão geral (Gestão)', () => {
    it('traz todos (inclusive rascunhos) com a OS e o contrato', async () => {
        const budgets = chain({ data: [row({ orders: { id: 9, order_mask: 'OS-2026-9', contract_id: 7 } }), row({ id: 5, orders: null })] });
        const contracts = chain({ data: [{ id: 7, description: 'Contrato A', code: 'C1' }] });
        const orders = chain({ data: [{ id: 9, type_code: 'C', type_sub_code: 'EL', object_code: 'M', priority_code: '3' }] });
        tables({ orders_budgets: budgets, contracts, v_orders: orders });
        const [first, second] = await orderBudgetsService.getOrderBudgetsOverview();
        expect(budgets.neq).not.toHaveBeenCalled();
        expect(budgets.eq).toHaveBeenCalledWith('is_deleted', false);
        expect(contracts.in).toHaveBeenCalledWith('id', [7]);
        expect(first).toMatchObject({
            id: '4', orderMask: 'OS-2026-9', contractId: '7', contractDescription: 'Contrato A',
            orderTypeCode: 'C', orderTypeSubCode: 'EL', orderObjectCode: 'M', orderPriorityCode: '3',
        });
        expect(second).toMatchObject({ id: '5', orderMask: '', contractId: null, contractDescription: 'Sem contrato' });
    });

    it('sem acesso ao contrato mostra o número', async () => {
        tables({
            orders_budgets: chain({ data: [row({ orders: { id: 9, order_mask: 'OS', contract_id: 7 } })] }),
            contracts: chain({ data: null, error: { message: 'negado' } }),
            v_orders: chain({ data: null, error: { message: 'negado' } }),
        });
        const [item] = await orderBudgetsService.getOrderBudgetsOverview();
        expect(item.contractDescription).toBe('Contrato 7');
    });
});

describe('exclusão do orçamento', () => {
    const docs = [{ file_path: 'companies/3/orders/9/budgets/4', file_name: 'a.pdf' }, { file_path: 'companies/3/orders/9/budgets/4', file_name: 'b.xls' }];

    it('exclui e só então move os anexos para a lixeira', async () => {
        const budgets = chain({ data: [{ id: 4 }] });
        const documents = chain({ data: docs });
        tables({ orders_budgets: budgets, orders_budgets_documents: documents });
        await orderBudgetsService.deleteOrderBudget('4');
        expect(documents.eq).toHaveBeenCalledWith('budget_id', '4');
        expect(budgets.update).toHaveBeenCalledWith({ is_deleted: true });
        expect(mockTrash).toHaveBeenCalledWith(['companies/3/orders/9/budgets/4/a.pdf', 'companies/3/orders/9/budgets/4/b.xls']);
    });

    it('sem anexos não chama a lixeira', async () => {
        tables({ orders_budgets: chain({ data: [{ id: 4 }] }), orders_budgets_documents: chain({ data: [] }) });
        await orderBudgetsService.deleteOrderBudget('4');
        expect(mockTrash).not.toHaveBeenCalled();
    });

    it('exclusão recusada não mexe nos arquivos', async () => {
        tables({ orders_budgets: chain({ data: [] }), orders_budgets_documents: chain({ data: docs }) });
        await expect(orderBudgetsService.deleteOrderBudget('4')).rejects.toThrow('Nada foi alterado');
        expect(mockTrash).not.toHaveBeenCalled();
    });

    it('falha na lixeira não desfaz a exclusão', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        mockTrash.mockRejectedValue(new Error('403'));
        tables({ orders_budgets: chain({ data: [{ id: 4 }] }), orders_budgets_documents: chain({ data: docs }) });
        await expect(orderBudgetsService.deleteOrderBudget('4')).resolves.toBeUndefined();
    });
});
