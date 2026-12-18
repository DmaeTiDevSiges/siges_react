const mockFrom = jest.fn();
const mockRpc = jest.fn();
const mockUpload = jest.fn();
jest.mock('../core/supabase', () => ({ supabase: { from: (t: string) => mockFrom(t), rpc: (...a: unknown[]) => mockRpc(...a) } }));
jest.mock('../users/usersService', () => ({ usersService: { getCurrentUser: jest.fn().mockResolvedValue({ id: '1', companyId: '7' }) } }));
jest.mock('../media/r2Service', () => ({ uploadFile: (...a: unknown[]) => mockUpload(...a) }));

import { servicesInvoicesService as svc } from './servicesInvoicesService';

const chain = (data: unknown) => {
    const q: any = { then: (ok: any) => Promise.resolve({ data, error: null }).then(ok) };
    for (const n of ['select', 'eq', 'neq', 'in', 'order']) q[n] = jest.fn(() => q);
    return q;
};
const input = { supplierId: '3', number: ' 154 ', issuedAt: '2026-12-10', description: ' Mecânica ', amount: 5000 };

beforeEach(() => {
    jest.clearAllMocks();
    mockRpc.mockResolvedValue({ data: 41, error: null });
    mockUpload.mockResolvedValue({ path: 'x' });
});

describe('servicesInvoicesService', () => {
    it('abatido e saldo saem dos serviços associados; canceladas ficam de fora', async () => {
        const q = chain([{
            id: 1, provider_company_id: 7, supplier_id: 3, number: '154', issued_at: '2026-12-10', description: 'Mecânica', amount: 5000, status: 'finalized',
            supplier: { name: 'Prestador X' },
            links: [{ service: { amount: 7.7, value_unit: 47.49 } }, { service: { amount: 1, value_unit: 0.1 } }, { service: null }],
        }]);
        mockFrom.mockReturnValue(q);
        const [invoice] = await svc.getServiceInvoices();
        expect(q.neq).toHaveBeenCalledWith('status', 'cancelled');
        expect(invoice).toMatchObject({ id: '1', providerCompanyId: '7', supplierName: 'Prestador X', amount: 5000, used: 365.77, balance: 4634.23 });
    });

    it('envia o PDF antes de gravar', async () => {
        await expect(svc.saveServiceInvoice(null, { ...input, file: { name: 'nota fiscal.pdf' } as File })).resolves.toBe('41');
        const path = mockUpload.mock.calls[0][1] as string;
        expect(path).toMatch(/^materials\/invoices\/7\/services\/\d+_nota_fiscal\.pdf$/);
        expect(mockRpc).toHaveBeenCalledWith('fn_services_invoice_save', {
            p_id: null,
            p_invoice: { supplier_id: 3, number: '154', issued_at: '2026-12-10', description: 'Mecânica', amount: 5000, file_path: path, file_name: 'nota fiscal.pdf' },
        });
    });

    it('falha no envio do PDF não grava a NF', async () => {
        mockUpload.mockRejectedValue(new Error('sem rede'));
        await expect(svc.saveServiceInvoice(null, { ...input, file: { name: 'a.pdf' } as File })).rejects.toThrow('sem rede');
        expect(mockRpc).not.toHaveBeenCalled();
    });

    it('traduz NF repetida e mantém a mensagem do banco nos demais erros', async () => {
        mockRpc.mockResolvedValueOnce({ data: null, error: { code: '23505', message: 'duplicate key' } });
        await expect(svc.saveServiceInvoice('9', input)).rejects.toThrow('Esta NF já foi registrada para o prestador.');
        mockRpc.mockResolvedValueOnce({ data: null, error: { code: 'P0001', message: 'Saldo insuficiente na NF. Disponível: R$ 100,00' } });
        await expect(svc.linkServiceInvoice('4', '154')).rejects.toThrow('Saldo insuficiente na NF. Disponível: R$ 100,00');
        expect(mockRpc).toHaveBeenLastCalledWith('fn_visit_service_invoice_link', { p_ovs_id: 4, p_invoice_id: 154 });
    });

    it('associações da visita', async () => {
        const q = chain([{ id: 5, ovs_id: 4, invoice_id: 1, invoice: { number: '154', supplier: { name: 'Prestador X' } } }]);
        mockFrom.mockReturnValue(q);
        await expect(svc.getVisitServiceInvoiceLinks('9')).resolves.toEqual([{ id: '5', ovsId: '4', invoiceId: '1', invoiceNumber: '154', supplierName: 'Prestador X' }]);
        expect(q.eq).toHaveBeenCalledWith('service.ov_id', 9);
    });

    it('usos da NF com visita, serviço e valor abatido', async () => {
        mockFrom.mockImplementation((t: string) => chain({
            orders_visits_services_invoices: [{ ovs_id: 4 }],
            v_orders_visits_services: [{ id: 4, ov_id: 9, description: 'Auxiliar mecânica', amount: 7.7, value_unit: 47.49 }],
            v_orders_visits: [{ id: 9, ov_mask: '2345.1.2026.03' }],
        }[t]));
        await expect(svc.getServiceInvoiceUses('1')).resolves.toEqual([
            { ovsId: '4', visitId: '9', visitMask: '2345.1.2026.03', serviceDescription: 'Auxiliar mecânica', quantity: 7.7, unitPrice: 47.49, amount: 365.67 },
        ]);
    });
});

describe('número da NF para o relatório', () => {
    it('devolve serviço → número', async () => {
        mockRpc.mockResolvedValue({ data: [{ ovs_id: 4, number: '154' }], error: null });
        await expect(svc.getVisitServiceInvoiceNumbers('9')).resolves.toEqual({ '4': '154' });
        expect(mockRpc).toHaveBeenCalledWith('fn_visit_service_invoice_numbers', { p_ov_id: 9 });
    });
});
