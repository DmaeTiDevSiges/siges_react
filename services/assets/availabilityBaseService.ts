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

let viewColumns: string | null = null;

/**
 * A visão repete quase todas as colunas da tabela. Dela vêm só a identificação e
 * o que a tabela não tem (nomes de outros cadastros). A lista sai de uma linha de
 * cada, para acompanhar a visão do banco sem ficar fixa aqui.
 */
const namesFromView = async (): Promise<string> => {
    if (viewColumns) return viewColumns;
    const sample = async (table: string) => {
        const { data, error } = await supabase.from(table).select('*').range(0, 0);
        if (error) throw error;
        return data?.[0] as Record<string, unknown> | undefined;
    };
    const [view, table] = await Promise.all([sample('v_units_assets_tags'), sample('cfg_units_assets_tags')]);
    if (!view || !table) return '*';
    viewColumns = ['id', 'unit_id', ...Object.keys(view).filter(column => !(column in table))].join(', ');
    return viewColumns;
};

export const availabilityBaseService = {
    /** Situação atual dos setores (muda com frequência); de todas as unidades ou de uma. */
    async getUnitAvailabilityStatus(unitId?: string): Promise<AvailabilityStatus> {
        const ofUnit = (q: any) => (unitId ? q.eq('unit_id', unitId) : q);
        const links = (filter?: (q: any) => any) =>
            fetchAll('cfg_units_assets_tags_links', 'unit_asset_tag_id, parent_id', ['unit_asset_tag_id', 'parent_id'], filter);
        const columns = await namesFromView();
        const [tagViews, nodes, allLinks] = await Promise.all([
            fetchAll('v_units_assets_tags', columns, ['id'], ofUnit),
            fetchAll('cfg_units_assets_tags', '*', ['id'], q => ofUnit(q.eq('is_deleted', false))),
            unitId ? null : links(),
        ]);
        // Os vínculos não têm a unidade: são buscados pelos setores dela.
        const ids = nodes.map(n => n.id);
        return { tagViews, nodes, links: allLinks ?? (ids.length ? await links(q => q.in('unit_asset_tag_id', ids)) : []) };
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
