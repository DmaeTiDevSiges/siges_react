/**
 * Compra direta: notas de entrada e consultas de estoque por nota.
 * A regra (saldo, PEPS, preço, pendências) vive no banco — migrations
 * 20261226 e 20261227; aqui só há RPCs e leituras.
 */
import { supabase } from '../core/supabase';
import { usersService } from '../users/usersService';
import { uploadInvoiceFile } from './invoiceFile';
import { deleteFile } from '../media/r2Service';
import { getCompanyOneStatementData } from './materialStatementData';
import type { LaunchOrigin, MaterialInvoice, MaterialInvoiceInput, MaterialInvoiceItem, StockPending, StockStatementEntry } from '../../types';

const OPENING_LABEL = 'Saldo inicial';
const invoiceLabel = (invoice: any): string => (invoice?.is_opening || invoice?.number === 'SALDO INICIAL' ? OPENING_LABEL : invoice?.number === 'AJUSTE' ? 'Ajuste' : invoice?.number || '');
/** Nota de ajuste é interna: o link só existe para nota de verdade. */
const invoiceLinkId = (invoice: any): string | undefined => (invoice?.id != null && !invoice.is_adjustment ? String(invoice.id) : undefined);

const fail = (error: { code?: string; message?: string }): never => {
    if (error.code === '23505') throw new Error('Esta nota fiscal já foi registrada para o fornecedor.');
    throw new Error(error.message || 'Falha ao gravar a nota fiscal.');
};

/** Limpeza do R2 (vai para a lixeira): se falhar, sobra um arquivo órfão, mas o salvamento não muda. */
const discardFile = async (path: string): Promise<void> => {
    try {
        await deleteFile(path);
    } catch (error) {
        console.error('Anexo de NF não apagado:', path, error);
    }
};

const mapItem = (row: any): MaterialInvoiceItem => ({
    id: String(row.id),
    materialId: String(row.material_id),
    materialDescription: row.material?.description || '',
    materialCode: row.material?.code || '',
    unit: row.material?.unit || '',
    quantity: Number(row.quantity),
    unitPrice: Number(row.unit_price),
    balance: Number(row.balance),
    isAdjusted: !!row.adjustments?.length,
});

/** Linha de materials_invoices (com fornecedor, almoxarifado e itens) no formato da tela. */
const toInvoice = (row: any, item: (row: any) => MaterialInvoiceItem): MaterialInvoice => ({
    id: String(row.id),
    providerCompanyId: String(row.provider_company_id),
    supplierId: row.supplier_id != null ? String(row.supplier_id) : '',
    supplierName: row.supplier?.name || '',
    number: invoiceLabel(row),
    series: row.series || '',
    issuedAt: row.issued_at,
    warehouseId: String(row.warehouse_id),
    warehouseName: row.warehouse?.description || '',
    isOpening: !!row.is_opening,
    status: row.status,
    filePath: row.file_path || undefined,
    fileName: row.file_name || undefined,
    items: (row.items || []).map(item),
});

const isSuperAdmin = (user: any): boolean => !!(user?.isAdminSuper ?? user?.is_admin_super);

/** Máscara da visita e dados do ativo, por id do ativo na visita. Complemento: se falhar, vem vazio. */
const getVisitAssetsById = async (ids: (number | string | null | undefined)[]): Promise<Map<string, any>> => {
    const ovaIds = Array.from(new Set(ids.filter(Boolean)));
    if (ovaIds.length === 0) return new Map();
    const { data } = await supabase.from('v_orders_visits_assets').select('id, ov_mask, code, description').in('id', ovaIds);
    return new Map((data || []).map((a: any) => [String(a.id), a]));
};

export const invoicesService = {
    /** Processo de compra da empresa do usuário. Na dúvida, o processo antigo. */
    async getMyPurchaseFlow(): Promise<'approval' | 'direct'> {
        const user = await usersService.getCurrentUser();
        return invoicesService.getPurchaseFlow(user?.companyId);
    },

    /** Processo de compra de uma empresa (ex.: a prestadora da OS). */
    async getPurchaseFlow(companyId?: string | null): Promise<'approval' | 'direct'> {
        if (!companyId) return 'approval';
        const { data, error } = await supabase.from('v_companies').select('purchase_flow').eq('id', parseInt(companyId)).single();
        if (error) return 'approval';
        return data?.purchase_flow === 'direct' ? 'direct' : 'approval';
    },

    /** Todas as notas, ou só a do id informado. */
    async getMaterialInvoices(id?: string): Promise<MaterialInvoice[]> {
        let query = supabase
            .from('materials_invoices')
            .select('*, supplier:materials_suppliers(name), warehouse:warehouses(description), items:materials_invoices_items(*, material:materials(code, description, unit), adjustments:materials_adjustments_lots(adjustment_id))')
            .eq('is_adjustment', false);
        if (id) query = query.eq('id', parseInt(id));
        const { data, error } = await query
            .order('issued_at', { ascending: false })
            .order('id', { ascending: false });
        if (error) throw error;

        // Correção de preço move o saldo para um lote de ajuste: ele continua em estoque e
        // não pode aparecer como usado na nota de origem.
        const items = (data || []).flatMap((row: any) => row.items || []);
        const moved = new Map<string, any>();
        if (items.some((i: any) => i.replaced_by_item_id)) {
            const adjusted = await supabase
                .from('materials_invoices_items')
                .select('id, balance, replaced_by_item_id, invoice:materials_invoices!inner(is_adjustment)')
                .in('material_id', Array.from(new Set(items.filter((i: any) => i.replaced_by_item_id).map((i: any) => i.material_id))))
                .eq('invoice.is_adjustment', true);
            if (adjusted.error) throw adjusted.error;
            (adjusted.data || []).forEach((i: any) => moved.set(String(i.id), i));
        }
        const withMoved = (row: any): MaterialInvoiceItem => {
            const item = mapItem(row);
            if (!row.replaced_by_item_id) return item;
            let last = moved.get(String(row.replaced_by_item_id));
            while (last?.replaced_by_item_id) last = moved.get(String(last.replaced_by_item_id));
            return { ...item, isAdjusted: true, balance: Math.min(item.quantity, (item.balance || 0) + Number(last?.balance || 0)) };
        };

        return (data || []).map((row: any) => toInvoice(row, withMoved));
    },

    /**
     * NF de origem de um material lançado, para quem vê a visita mesmo sem acesso a notas
     * (fn_launch_invoice). Nota que não é origem de lançamento não vem.
     */
    async getLaunchInvoice(id: string): Promise<MaterialInvoice | null> {
        const { data, error } = await supabase.rpc('fn_launch_invoice', { p_id: parseInt(id) });
        if (error) throw error;
        if (!data) return null;
        return toInvoice(data, (row: any) => {
            const item = mapItem(row);
            if (!row.replaced_by_item_id) return item;
            return { ...item, isAdjusted: true, balance: Math.min(item.quantity, (item.balance || 0) + Number(row.final_balance || 0)) };
        });
    },

    /** Cria (id null) ou corrige uma nota. Rascunho não mexe no estoque. */
    async saveMaterialInvoice(id: string | null, input: MaterialInvoiceInput): Promise<string> {
        let filePath = input.filePath || null;
        let fileName = input.fileName || null;
        let replacedPath: string | null = null;
        let uploadedPath: string | null = null;
        if (input.file) {
            // Lido do banco: numa nova tentativa, o caminho vindo da tela já está velho.
            if (id) {
                const current = await supabase.from('materials_invoices').select('file_path').eq('id', parseInt(id)).single();
                replacedPath = current.data?.file_path || null;
            }
            filePath = await uploadInvoiceFile(input.file);
            fileName = input.file.name;
            uploadedPath = filePath;
        }
        const { data, error } = await supabase.rpc('fn_materials_invoice_save', {
            p_id: id ? parseInt(id) : null,
            p_invoice: {
                supplier_id: parseInt(input.supplierId),
                number: input.number.trim(),
                series: input.series.trim(),
                issued_at: input.issuedAt,
                warehouse_id: parseInt(input.warehouseId),
                file_path: filePath,
                file_name: fileName,
                items: input.items.map(item => ({
                    id: item.id ? parseInt(item.id) : null,
                    material_id: parseInt(item.materialId),
                    quantity: item.quantity,
                    unit_price: item.unitPrice,
                })),
            },
        });
        if (error) {
            // Só com recusa do banco (há código): sem resposta, a nota pode ter sido gravada.
            if (uploadedPath && error.code) await discardFile(uploadedPath);
            fail(error);
        }
        // O anexo trocado só sai depois de a nota ser gravada com o novo.
        if (replacedPath && replacedPath !== uploadedPath) await discardFile(replacedPath);
        return String(data);
    },

    async finalizeMaterialInvoice(id: string): Promise<void> {
        const { error } = await supabase.rpc('fn_materials_invoice_finalize', { p_id: parseInt(id) });
        if (error) fail(error);
    },

    async cancelMaterialInvoice(id: string): Promise<void> {
        const { error } = await supabase.rpc('fn_materials_invoice_cancel', { p_id: parseInt(id) });
        if (error) fail(error);
    },

    /** Nota finalizada: o banco valida quem pode e o que bloqueia (migrations 20261236 e 20261239). */
    async deleteFinalizedInvoice(id: string, justification: string): Promise<void> {
        const { error } = await supabase.rpc('fn_materials_invoice_delete', { p_id: parseInt(id), p_justification: justification });
        if (error) fail(error);
    },

    /** PDF de nota já finalizada que ficou sem anexo (migration 20261241). */
    async attachInvoiceFile(id: string, file: File): Promise<string> {
        const filePath = await uploadInvoiceFile(file);
        const { error } = await supabase.rpc('fn_materials_invoice_attach', { p_id: parseInt(id), p_file_path: filePath, p_file_name: file.name });
        if (error) fail(error);
        return filePath;
    },

    /** Saldo por nota, na ordem em que será consumido. */
    async getMaterialLots(materialId: string): Promise<MaterialInvoiceItem[]> {
        const shared = await getCompanyOneStatementData(materialId);
        const { data, error } = shared ? { data: shared.lots, error: null } : await supabase
            .from('materials_invoices_items')
            .select('*, invoice:materials_invoices!inner(id, number, issued_at, is_opening, is_adjustment, status, warehouse_id, supplier:materials_suppliers(name), warehouse:warehouses(description))')
            .eq('material_id', parseInt(materialId))
            .eq('invoice.status', 'finalized')
            .gt('balance', 0);
        if (error) throw error;
        const order = (r: any) => `${r.invoice?.is_opening ? 0 : 1}|${r.invoice?.issued_at}|${String(r.id).padStart(12, '0')}`;
        return [...(data || [])]
            .sort((a, b) => order(a).localeCompare(order(b)))
            .map((row: any) => ({
                ...mapItem(row),
                invoiceNumber: invoiceLabel(row.invoice),
                supplierName: row.invoice?.supplier?.name || '',
                issuedAt: row.invoice?.issued_at,
                warehouseName: row.invoice?.warehouse?.description || '',
                warehouseId: String(row.invoice?.warehouse_id ?? ''),
                invoiceId: invoiceLinkId(row.invoice),
            }));
    },

    /** Entradas (notas finalizadas) e usos nas visitas, do mais recente ao mais antigo. */
    async getMaterialStatement(materialId: string): Promise<StockStatementEntry[]> {
        const id = parseInt(materialId);
        const shared = await getCompanyOneStatementData(materialId);
        const [entries, uses] = shared ? [{ data: shared.entries, error: null }, { data: shared.uses, error: null }] : await Promise.all([
            supabase.from('materials_invoices_items')
                .select('quantity, unit_price, invoice:materials_invoices!inner(id, number, issued_at, is_opening, status, warehouse_id)')
                .eq('material_id', id).eq('invoice.status', 'finalized').eq('invoice.is_adjustment', false),
            supabase.from('orders_visits_assets_materials_lots')
                .select('quantity, unit_price, created_at, item:materials_invoices_items!inner(material_id, invoice:materials_invoices(id, number, is_opening, is_adjustment, warehouse_id)), launch:orders_visits_assets_materials(ov_id, ova_id)')
                .eq('item.material_id', id),
        ]);
        if (entries.error) throw entries.error;
        if (uses.error) throw uses.error;

        // Máscara da visita e ativo: vêm da view de ativos da visita.
        const byOva = await getVisitAssetsById((uses.data || []).map((u: any) => u.launch?.ova_id));

        const list: StockStatementEntry[] = [
            ...(entries.data || []).map((e: any) => ({
                date: e.invoice?.issued_at,
                warehouseId: String(e.invoice?.warehouse_id ?? ''),
                invoiceId: e.invoice?.id != null ? String(e.invoice.id) : undefined,
                kind: 'entry' as const,
                quantity: Number(e.quantity),
                unitPrice: Number(e.unit_price),
                invoiceNumber: invoiceLabel(e.invoice),
            })),
            ...(uses.data || []).map((u: any) => ({
                date: u.created_at,
                warehouseId: String(u.item?.invoice?.warehouse_id ?? ''),
                invoiceId: invoiceLinkId(u.item?.invoice),
                kind: 'use' as const,
                quantity: Number(u.quantity),
                unitPrice: Number(u.unit_price),
                invoiceNumber: invoiceLabel(u.item?.invoice),
                visitId: u.launch?.ov_id != null ? String(u.launch.ov_id) : undefined,
                ovaId: u.launch?.ova_id != null ? String(u.launch.ova_id) : undefined,
                visitMask: byOva.get(String(u.launch?.ova_id))?.ov_mask || undefined,
                assetCode: byOva.get(String(u.launch?.ova_id))?.code || undefined,
                assetDescription: byOva.get(String(u.launch?.ova_id))?.description || undefined,
            })),
        ];
        return list.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    },

    /** Lançamentos aguardando nota, na ordem em que serão atendidos. */
    async getStockPendings(): Promise<StockPending[]> {
        const user = await usersService.getCurrentUser();
        let query = supabase
            .from('orders_visits_assets_materials')
            .select('id, material_id, ov_id, ova_id, created_at, stock_pending_qty, material:materials!inner(description, provider_company_id)')
            .gt('stock_pending_qty', 0)
            .eq('is_deleted', false)
            .order('id');
        if (!isSuperAdmin(user) && user?.companyId) query = query.eq('material.provider_company_id', parseInt(user.companyId));
        const { data, error } = await query;
        if (error) throw error;
        const byOva = await getVisitAssetsById((data || []).map((row: any) => row.ova_id));
        return (data || []).map((row: any) => ({
            ovamId: String(row.id),
            materialId: String(row.material_id),
            materialDescription: row.material?.description || '',
            quantity: Number(row.stock_pending_qty),
            visitId: String(row.ov_id),
            ovaId: row.ova_id != null ? String(row.ova_id) : undefined,
            visitMask: byOva.get(String(row.ova_id))?.ov_mask || undefined,
            assetCode: byOva.get(String(row.ova_id))?.code || undefined,
            assetDescription: byOva.get(String(row.ova_id))?.description || undefined,
            createdAt: row.created_at || '',
        }));
    },

    /**
     * De quais notas saiu cada lançamento, visível a quem vê a visita (fn_launch_origins).
     * A nota abre por getLaunchInvoice, também sem exigir acesso a notas.
     */
    async getLaunchOrigins(ovamIds: string[]): Promise<LaunchOrigin[]> {
        const ids = ovamIds.map(Number).filter(Number.isFinite);
        if (ids.length === 0) return [];
        const { data, error } = await supabase.rpc('fn_launch_origins', { p_ovam_ids: ids });
        if (error) throw error;
        return ((data as any[]) || []).map((row: any) => ({
            ovamId: String(row.ovam_id),
            invoiceId: invoiceLinkId({ id: row.invoice_id, is_adjustment: row.is_adjustment }),
            invoiceNumber: invoiceLabel(row),
            supplierName: row.supplier_name || '',
            quantity: Number(row.quantity),
            unitPrice: Number(row.unit_price),
        }));
    },
};
