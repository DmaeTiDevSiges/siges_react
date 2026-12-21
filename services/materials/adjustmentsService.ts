/**
 * Ajuste de inventário (compra direta). A regra vive no banco
 * (fn_material_adjust, migrations 20261231/20261232); aqui, a RPC e a leitura.
 */
import { supabase } from '../core/supabase';
import { getCompanyOneStatementData } from './materialStatementData';
import type { AdjustmentInput, StockStatementEntry } from '../../types';

const KIND = { out: 'adjust_out', in: 'adjust_in', price: 'price' } as const;

export const adjustmentsService = {
    async adjustMaterialStock(input: AdjustmentInput): Promise<string> {
        const { data, error } = await supabase.rpc('fn_material_adjust', {
            p: {
                type: input.type,
                warehouse_id: parseInt(input.warehouseId),
                material_id: parseInt(input.materialId),
                quantity: input.quantity ?? null,
                unit_price: input.unitPrice ?? null,
                invoice_item_id: input.invoiceItemId ? parseInt(input.invoiceItemId) : null,
                reason: input.reason,
                justification: input.justification.trim(),
                request_key: input.requestKey,
            },
        });
        if (error) throw new Error(error.message || 'Falha ao ajustar o estoque.');
        return String(data);
    },

    /** Ajustes do material no formato do extrato. */
    async getMaterialAdjustments(materialId: string): Promise<StockStatementEntry[]> {
        const shared = await getCompanyOneStatementData(materialId);
        const { data, error } = shared ? { data: shared.adjustments, error: null } : await supabase
            .from('materials_adjustments')
            .select('*, source:materials_invoices_items!source_item_id(invoice:materials_invoices(id, number, is_opening, is_adjustment)), user:users!created_user_id(name_short)')
            .eq('material_id', parseInt(materialId))
            .order('created_at');
        if (error) throw error;
        return (data || []).map((row: any) => {
            const invoice = row.source?.invoice;
            return {
                id: String(row.id),
                date: row.created_at,
                kind: KIND[row.type as keyof typeof KIND],
                warehouseId: String(row.warehouse_id),
                quantity: Number(row.quantity),
                unitPrice: Number(row.new_price ?? 0),
                oldPrice: row.old_price != null ? Number(row.old_price) : undefined,
                invoiceNumber: invoice ? (invoice.is_opening || invoice.number === 'SALDO INICIAL' ? 'Saldo inicial' : invoice.number === 'AJUSTE' ? 'Ajuste' : invoice.number) : '',
                invoiceId: invoice && !invoice.is_adjustment ? String(invoice.id) : undefined,
                reason: row.reason,
                justification: row.justification,
                userName: row.user?.name_short || undefined,
            };
        });
    },
};
