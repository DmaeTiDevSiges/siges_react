/**
 * Dados do extrato de material para usuários da empresa 1 (migration 20261269).
 * Eles veem o extrato de qualquer empresa sem abrir a RLS das notas; os demais
 * perfis seguem pelas consultas normais (RLS de materials_invoices).
 */
import { supabase } from '../core/supabase';
import { usersService } from '../users/usersService';

export interface MaterialStatementData {
    lots: any[];
    entries: any[];
    uses: any[];
    adjustments: any[];
}

/** `null` quando o usuário deve seguir pelas consultas com RLS. */
export const getCompanyOneStatementData = async (materialId: string): Promise<MaterialStatementData | null> => {
    const user: any = await usersService.getCurrentUser();
    const isSuper = !!(user?.isAdminSuper ?? user?.is_admin_super);
    if (isSuper || String(user?.companyId ?? '') !== '1') return null;

    const { data, error } = await supabase.rpc('fn_material_statement_data', { p_material_id: parseInt(materialId) });
    if (error) throw error;
    return {
        lots: data?.lots || [],
        entries: data?.entries || [],
        uses: data?.uses || [],
        adjustments: data?.adjustments || [],
    };
};
