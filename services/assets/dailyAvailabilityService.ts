import { supabase } from '../core/supabase';
import type { DailyAvailabilityAsset } from '../../types';

interface DailyAvailabilityRow {
    id: number;
    unit_id: number;
    unit_description: string | null;
    unit_type_parent_id: number | null;
    tag_sub_description: string | null;
    days: {
        day: string;
        is_available: boolean | null;
        rate: number;
        is_countable: boolean;
        reported_at: string | null;
        is_estimated: boolean;
        since: string | null;
        reason: string | null;
        comments: string | null;
    }[];
}

export const dailyAvailabilityService = {
    /** Situação de cada ativo do setor no fim de cada dia do mês ("2026-12"). */
    async getDailyAvailability(systemParentId: string, assetTagId: string, month: string): Promise<DailyAvailabilityAsset[]> {
        const { data, error } = await supabase.rpc('fn_units_assets_tags_daily_availability', {
            p_system_parent_id: Number(systemParentId),
            p_asset_tag_id: Number(assetTagId),
            p_month: `${month}-01`,
        });
        if (error) throw error;

        return ((data || []) as DailyAvailabilityRow[]).map(row => ({
            id: String(row.id),
            unitId: String(row.unit_id),
            unitDescription: row.unit_description || '',
            unitTypeParentId: row.unit_type_parent_id == null ? null : String(row.unit_type_parent_id),
            subDescription: row.tag_sub_description || '',
            days: row.days.map(d => ({
                day: d.day,
                isAvailable: d.is_available,
                rate: Number(d.rate) || 0,
                isCountable: d.is_countable,
                reportedAt: d.reported_at,
                isEstimated: d.is_estimated,
                since: d.since,
                reason: d.reason,
                comments: d.comments,
            })),
        }));
    },
};
