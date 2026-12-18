/**
 * NFs de serviço e a associação ao serviço da visita.
 * A regra (permissão, situação, saldo) vive no banco — migration 20261256. O abatido
 * não é gravado: é quantidade × valor unitário do serviço associado.
 */
import { supabase } from '../core/supabase';
import { uploadInvoiceFile } from '../materials/invoiceFile';
import { serviceInvoiceAmount } from '../../utils/serviceInvoices';
import type { ServiceInvoice, ServiceInvoiceInput, ServiceInvoiceLink, ServiceInvoiceUse } from '../../types';

const call = async (fn: string, args: Record<string, unknown>): Promise<any> => {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) throw new Error(error.code === '23505' ? 'Esta NF já foi registrada para o prestador.' : error.message || 'Falha ao gravar a NF de serviço.');
    return data;
};

export const servicesInvoicesService = {
    /** NFs visíveis ao usuário (a RLS limita à própria empresa), sem as excluídas. */
    async getServiceInvoices(): Promise<ServiceInvoice[]> {
        const { data, error } = await supabase
            .from('services_invoices')
            .select('*, supplier:materials_suppliers(name), links:orders_visits_services_invoices(service:orders_visits_services(amount, value_unit))')
            .neq('status', 'cancelled')
            .order('issued_at', { ascending: false })
            .order('id', { ascending: false });
        if (error) throw error;
        return (data || []).map((row: any) => {
            const cents = (value: number) => Math.round(value * 100);
            const used = (row.links || []).reduce((sum: number, l: any) =>
                sum + cents(serviceInvoiceAmount(Number(l.service?.amount || 0), Number(l.service?.value_unit || 0))), 0);
            const amount = Number(row.amount);
            return {
                id: String(row.id),
                providerCompanyId: String(row.provider_company_id),
                supplierId: String(row.supplier_id),
                supplierName: row.supplier?.name || '',
                number: row.number,
                issuedAt: row.issued_at,
                description: row.description,
                amount,
                used: used / 100,
                balance: (cents(amount) - used) / 100,
                status: row.status,
                filePath: row.file_path || undefined,
                fileName: row.file_name || undefined,
            };
        });
    },

    /** Envia o PDF e devolve o caminho (a tela guarda para não reenviar). */
    async uploadServiceInvoiceFile(file: File): Promise<string> {
        return uploadInvoiceFile(file, 'services');
    },

    /** Cria (id null) ou altera um rascunho. */
    async saveServiceInvoice(id: string | null, input: ServiceInvoiceInput): Promise<string> {
        const filePath = input.file ? await uploadInvoiceFile(input.file, 'services') : input.filePath || null;
        const data = await call('fn_services_invoice_save', {
            p_id: id ? parseInt(id) : null,
            p_invoice: {
                supplier_id: parseInt(input.supplierId),
                number: input.number.trim(),
                issued_at: input.issuedAt,
                description: input.description.trim(),
                amount: input.amount,
                file_path: filePath,
                file_name: input.file ? input.file.name : input.fileName || null,
            },
        });
        return String(data);
    },

    async finalizeServiceInvoice(id: string): Promise<void> {
        await call('fn_services_invoice_finalize', { p_id: parseInt(id) });
    },

    async cancelServiceInvoice(id: string): Promise<void> {
        await call('fn_services_invoice_cancel', { p_id: parseInt(id) });
    },

    /** Serviços de visita que abatem da NF. */
    async getServiceInvoiceUses(invoiceId: string): Promise<ServiceInvoiceUse[]> {
        const links = await supabase.from('orders_visits_services_invoices').select('ovs_id').eq('invoice_id', parseInt(invoiceId));
        if (links.error) throw links.error;
        const ids = (links.data || []).map((l: any) => l.ovs_id);
        if (ids.length === 0) return [];
        const services = await supabase.from('v_orders_visits_services').select('id, ov_id, description, amount, value_unit').in('id', ids);
        if (services.error) throw services.error;
        const visitIds = Array.from(new Set((services.data || []).map((s: any) => s.ov_id)));
        const visits = await supabase.from('v_orders_visits').select('id, ov_mask').in('id', visitIds);
        const masks = new Map((visits.data || []).map((v: any) => [String(v.id), v.ov_mask]));
        return (services.data || []).map((s: any) => ({
            ovsId: String(s.id),
            visitId: String(s.ov_id),
            visitMask: masks.get(String(s.ov_id)) || '',
            serviceDescription: s.description || '',
            quantity: Number(s.amount),
            unitPrice: Number(s.value_unit),
            amount: serviceInvoiceAmount(Number(s.amount), Number(s.value_unit)),
        }));
    },

    /** NF de cada serviço da visita. Quem não pode ver NFs recebe lista vazia (RLS). */
    async getVisitServiceInvoiceLinks(visitId: string): Promise<ServiceInvoiceLink[]> {
        const { data, error } = await supabase
            .from('orders_visits_services_invoices')
            .select('id, ovs_id, invoice_id, invoice:services_invoices(number, supplier:materials_suppliers(name)), service:orders_visits_services!inner(ov_id)')
            .eq('service.ov_id', parseInt(visitId));
        if (error) throw error;
        return (data || []).map((row: any) => ({
            id: String(row.id),
            ovsId: String(row.ovs_id),
            invoiceId: String(row.invoice_id),
            invoiceNumber: row.invoice?.number || '',
            supplierName: row.invoice?.supplier?.name || '',
        }));
    },

    /**
     * Número da NF de cada serviço da visita, para o relatório PDF. Vale para quem
     * não pode ver NFs: a função do banco devolve só o número.
     */
    async getVisitServiceInvoiceNumbers(visitId: string): Promise<Record<string, string>> {
        const rows: { ovs_id: number; number: string }[] = (await call('fn_visit_service_invoice_numbers', { p_ov_id: parseInt(visitId) })) || [];
        return Object.fromEntries(rows.map(r => [String(r.ovs_id), r.number]));
    },

    /** Associa a NF ao serviço; se já houver outra, troca. */
    async linkServiceInvoice(ovsId: string, invoiceId: string): Promise<void> {
        await call('fn_visit_service_invoice_link', { p_ovs_id: parseInt(ovsId), p_invoice_id: parseInt(invoiceId) });
    },

    async unlinkServiceInvoice(ovsId: string): Promise<void> {
        await call('fn_visit_service_invoice_unlink', { p_ovs_id: parseInt(ovsId) });
    },
};
