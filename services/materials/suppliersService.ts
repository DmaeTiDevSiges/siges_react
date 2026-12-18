import { supabase } from '../core/supabase';
import { usersService } from '../users/usersService';
import { getBrazilTimestamp } from '../../utils/dateUtils';
import type { Supplier, SupplierType } from '../../types';
import { SupplierTypeConflictError } from '../../utils/suppliers';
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
    supplierType: row.supplier_type || 'supplier',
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
            supplier_type: data.supplierType || 'supplier',
        };
        if (!row.name) throw new Error('Informe o nome do fornecedor.');
        if (!isValidCpfCnpj(row.document)) throw new Error('Informe um CNPJ ou CPF válido.');

        const companyId = parseInt(data.providerCompanyId || user?.companyId || '');
        const table = supabase.from('materials_suppliers');
        const query = data.id
            ? table.update({ ...row, updated_user_id: userId, updated_at: getBrazilTimestamp() }).eq('id', parseInt(data.id))
            : table.insert({ ...row, provider_company_id: companyId, created_user_id: userId });
        const { data: saved, error } = await query.select().single();
        if (error?.code === '23505') {
            // O cadastro existente pode ser de um tipo que este usuário não enxerga: só o banco sabe.
            const conflict = data.id ? null : await supabase.rpc('fn_supplier_type_conflict', { p_company_id: companyId, p_document: row.document, p_type: row.supplier_type });
            const existing = conflict?.data?.[0];
            if (existing) throw new SupplierTypeConflictError(String(existing.id), existing.name);
            throw new Error(duplicateDocument);
        }
        if (error) throw error;
        return mapSupplier(saved);
    },

    /** Cadastro existente passa a servir também para o tipo pedido ("ambos"). */
    async addSupplierType(id: string, type: SupplierType): Promise<Supplier> {
        const { error } = await supabase.rpc('fn_supplier_add_type', { p_id: parseInt(id), p_type: type });
        if (error) throw new Error(error.message);
        const { data, error: readError } = await supabase.from('materials_suppliers').select('*').eq('id', parseInt(id)).single();
        if (readError) throw readError;
        return mapSupplier(data);
    },

    /** NFs (não canceladas) de material e de serviço que o usuário enxerga; > 0 impede a exclusão. */
    async countSupplierInvoices(id: string): Promise<number> {
        const results = await Promise.all(['materials_invoices', 'services_invoices'].map(table => supabase
            .from(table)
            .select('id', { count: 'exact', head: true })
            .eq('supplier_id', parseInt(id))
            .neq('status', 'cancelled')));
        return results.reduce((sum, { count, error }) => {
            if (error) throw error;
            return sum + (count ?? 0);
        }, 0);
    },

    /** Exclusão lógica: notas antigas continuam apontando para o fornecedor. O banco recusa se houver NF. */
    async deleteSupplier(id: string): Promise<void> {
        const user = await usersService.getCurrentUser();
        const { error } = await supabase
            .from('materials_suppliers')
            .update({ is_deleted: true, updated_user_id: user?.id ? parseInt(user.id) : null, updated_at: getBrazilTimestamp() })
            .eq('id', parseInt(id));
        if (error) throw error;
    },
};
