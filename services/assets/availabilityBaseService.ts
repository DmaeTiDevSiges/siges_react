import { supabase } from '../core/supabase';
import { companiesService } from '../companies/companiesService';
import type { AvailabilityBase } from '../offline/availabilityBase';

/** Download em lote das unidades e setores usados sem internet. */
const PAGE = 1000;

/** Todas as linhas, em páginas: o PostgREST corta respostas maiores sem avisar. */
const fetchAll = async (table: string, columns: string, orderBy: string[], filter?: (q: any) => any): Promise<any[]> => {
    const rows: any[] = [];
    for (let from = 0; ; from += PAGE) {
        let query: any = supabase.from(table).select(columns);
        if (filter) query = filter(query);
        for (const column of orderBy) query = query.order(column);
        const { data, error } = await query.range(from, from + PAGE - 1);
        if (error) throw error;
        rows.push(...(data || []));
        if ((data || []).length < PAGE) return rows;
    }
};

export type AvailabilityStatus = Pick<AvailabilityBase, 'tagViews' | 'nodes' | 'links'>;

export const availabilityBaseService = {
    /** Situação atual dos setores (muda com frequência). */
    async getUnitAvailabilityStatus(): Promise<AvailabilityStatus> {
        const [tagViews, nodes, links] = await Promise.all([
            fetchAll('v_units_assets_tags', '*', ['id']),
            fetchAll('cfg_units_assets_tags', '*', ['id'], q => q.eq('is_deleted', false)),
            fetchAll('cfg_units_assets_tags_links', 'unit_asset_tag_id, parent_id', ['unit_asset_tag_id', 'parent_id']),
        ]);
        return { tagViews, nodes, links };
    },

    async getUnitAvailabilityBase(): Promise<AvailabilityBase> {
        const [status, units, reasons, users, companies] = await Promise.all([
            availabilityBaseService.getUnitAvailabilityStatus(),
            fetchAll('v_units', '*', ['id']),
            fetchAll('cfg_assets_unavailable_reasons', 'id, description', ['description', 'id'], q => q.eq('is_available', true).eq('is_deleted', false)),
            fetchAll('users', 'id, name_short', ['id']),
            companiesService.getCompanies(),
        ]);
        return { ...status, units, reasons, users, companies };
    },
};
