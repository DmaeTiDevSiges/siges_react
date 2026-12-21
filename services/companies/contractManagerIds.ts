import { supabase } from '../core/supabase';

/**
 * Contratos em que o usuário é gestor (role 'manager'; o viewer não conta).
 * Usado para mostrar o estorno da aprovação financeira só a quem pode fazê-lo.
 */
export async function getManagerContractIds(userId: string): Promise<string[]> {
    const { data, error } = await supabase
        .from('contracts_managers')
        .select('contract_id')
        .eq('manager_id', userId)
        .eq('role', 'manager')
        .eq('is_deleted', false);

    if (error) {
        console.error('Error loading manager contracts:', error);
        return [];
    }
    return (data ?? []).map((row: { contract_id: number | string }) => String(row.contract_id));
}
