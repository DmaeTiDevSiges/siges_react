import { supabase } from '../core/supabase';
import { usersService } from '../users/usersService';
import { getBrazilTimestamp } from '../../utils/dateUtils';
import type { Supplier } from '../../types';
import { isValidCpfCnpj } from '../../utils/masks';

const mapSupplier = (row: any): Supplier => ({
    id: String(row.id),
    providerCompanyId: String(row.provider_company_id),
    document: row.document || '',
    name: row.name,
    contactName: row.contact_name || '',
    phone: row.phone || '',
    email: row.email || '',
    isAvailable: row.is_available !== false,
});

const duplicateDocument = 'Já existe um fornecedor com este CNPJ/CPF.';

export const suppliersService = {
    /** Fornecedores visíveis ao usuário (a RLS limita à própria empresa). */
    async getSuppliers(): Promise<Supplier[]> {
        const { data, error } = await supabase
            .from('materials_suppliers')
            .select('*')
            .eq('is_deleted', false)
            .order('name');
        if (error) throw error;
        return (data || []).map(mapSupplier);
    },

    async saveSupplier(data: Partial<Supplier>): Promise<Supplier> {
        const user = await usersService.getCurrentUser();
        const userId = user?.id ? parseInt(user.id) : null;
        const row = {
            name: (data.name || '').trim(),
            document: (data.document || '').replace(/\D/g, ''),
            contact_name: data.contactName?.trim() || null,
            phone: data.phone?.trim() || null,
            email: data.email?.trim() || null,
            is_available: data.isAvailable !== false,
        };
        if (!row.name) throw new Error('Informe o nome do fornecedor.');
        if (!isValidCpfCnpj(row.document)) throw new Error('Informe um CNPJ ou CPF válido.');

        const table = supabase.from('materials_suppliers');
        const query = data.id
            ? table.update({ ...row, updated_user_id: userId, updated_at: getBrazilTimestamp() }).eq('id', parseInt(data.id))
            : table.insert({ ...row, provider_company_id: parseInt(data.providerCompanyId || user?.companyId || ''), created_user_id: userId });
        const { data: saved, error } = await query.select().single();
        if (error) throw error.code === '23505' ? new Error(duplicateDocument) : error;
        return mapSupplier(saved);
    },

    /** Exclusão lógica: notas antigas continuam apontando para o fornecedor. */
    /** Quantidade de NFs (não canceladas) do fornecedor; > 0 impede a exclusão. */
    async countSupplierInvoices(id: string): Promise<number> {
        const { count, error } = await supabase
            .from('materials_invoices')
            .select('id', { count: 'exact', head: true })
            .eq('supplier_id', parseInt(id))
            .neq('status', 'cancelled');
        if (error) throw error;
        return count ?? 0;
    },

    async deleteSupplier(id: string): Promise<void> {
        const user = await usersService.getCurrentUser();
        const { error } = await supabase
            .from('materials_suppliers')
            .update({ is_deleted: true, updated_user_id: user?.id ? parseInt(user.id) : null, updated_at: getBrazilTimestamp() })
            .eq('id', parseInt(id));
        if (error) throw error;
    },
};
