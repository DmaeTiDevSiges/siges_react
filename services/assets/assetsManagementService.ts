import type {
    AssetCost, AssetFailure, AssetOpenAlert, AssetsManagementData, OrdersBreakdown, OrdersBreakdownGroup, OrdersBreakdownItem, Period,
} from '../../types/assetsManagement';
import { supabase } from '../core/supabase';

type Row = Record<string, any>;

/** Ids do banco (número) viram texto; os que faltam continuam nulos. */
const withTextIds = (row: Row, keys: string[]): Row => {
    const result = { ...row };
    for (const key of keys) if (key in row) result[key] = row[key] == null ? null : String(row[key]);
    if ('cost' in row) result.cost = Number(row.cost ?? 0);
    return result;
};

const params = (period: Period, contractIds: string[]) => ({
    p_start: period.start,
    p_end: period.end,
    p_contract_ids: contractIds.length ? contractIds.map(Number) : null,
});

/** Leitura da Gestão > Ativos. Permissão e escopo por contrato são conferidos no banco. */
export const assetsManagementService = {
    async getAssetsManagement(period: Period, contractIds: string[]): Promise<AssetsManagementData> {
        const { data, error } = await supabase.rpc('fn_assets_management', params(period, contractIds));
        if (error) throw error;
        const result = (data ?? {}) as Row;
        return {
            failures: (result.failures ?? []).map((row: Row) => withTextIds(row, ['assetId', 'orderId', 'providerId']) as AssetFailure),
            costs: (result.costs ?? []).map((row: Row) => withTextIds(row, ['assetId', 'unitId']) as AssetCost),
            alerts: (result.alerts ?? []).map((row: Row) => withTextIds(row, ['id', 'assetId']) as AssetOpenAlert),
            previousCost: Number(result.previousCost ?? 0),
            ordersWithoutCause: Number(result.ordersWithoutCause ?? 0),
        };
    },

    /** OS que formaram um total da tela. */
    async getAssetsManagementOrders(period: Period, contractIds: string[], group: OrdersBreakdownGroup, key: string | null): Promise<OrdersBreakdown> {
        const { data, error } = await supabase.rpc('fn_assets_management_orders', { ...params(period, contractIds), p_group: group, p_key: key });
        if (error) throw error;
        const result = (data ?? {}) as Row;
        return {
            total: Number(result.total ?? 0),
            items: (result.items ?? []).map((row: Row) => withTextIds(row, ['orderId']) as OrdersBreakdownItem),
        };
    },
};
