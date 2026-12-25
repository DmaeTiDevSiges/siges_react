import { supabase } from '../core/supabase';
import type { LastRecorderReading } from '../../types';

/** Reportado, revisado e aprovado: rascunho e rejeitado não valem como marcação. */
const VALID_PROCESSING = [2, 3, 5];

interface ReadingRow {
    before_unit_asset_tag_id: number | null;
    after_unit_asset_tag_id: number | null;
    is_moved: boolean | null;
    before_recorder: number | null;
    after_recorder: number | null;
    reported_at: string | null;
}

/**
 * Marcação mais recente do registrador do Setor / Posição (linhas da mais nova
 * para a mais antiga). O registrador é do setor: se o ativo saiu dele, vale o
 * Antes; se chegou nele ou ficou, vale o Depois.
 */
export const pickLastReading = (rows: ReadingRow[], unitAssetTagId: string): { value: number; at: string | null } | null => {
    for (const row of rows) {
        const startedHere = String(row.before_unit_asset_tag_id) === unitAssetTagId;
        const endedHere = row.is_moved ? String(row.after_unit_asset_tag_id) === unitAssetTagId : startedHere;
        const value = (endedHere ? row.after_recorder : null) ?? (startedHere ? row.before_recorder : null);
        if (value !== null && value !== undefined) return { value: Number(value), at: row.reported_at };
    }
    return null;
};

/**
 * Última marcação do setor em outro relatório. `null` = nenhuma; `undefined` = não
 * deu para saber (sem setor ou falha), sem atrapalhar a abertura do relatório.
 * `reportedAt`: só marcações anteriores (relatório que já foi reportado).
 */
export const getLastRecorderReading = async ({ ovaId, unitAssetTagId, reportedAt }: {
    ovaId: string;
    unitAssetTagId?: string;
    reportedAt?: string;
}): Promise<LastRecorderReading | null | undefined> => {
    if (!unitAssetTagId) return undefined;
    try {
        let query = supabase
            .from('orders_visits_assets')
            .select('before_unit_asset_tag_id, after_unit_asset_tag_id, is_moved, before_recorder, after_recorder, reported_at')
            .eq('is_deleted', false)
            .eq('has_recorder', true)
            .in('processing_id', VALID_PROCESSING)
            .neq('id', parseInt(ovaId))
            .or(`before_unit_asset_tag_id.eq.${unitAssetTagId},after_unit_asset_tag_id.eq.${unitAssetTagId}`)
            .or('before_recorder.not.is.null,after_recorder.not.is.null');
        if (reportedAt) query = query.lt('reported_at', reportedAt);

        const [readings, sector] = await Promise.all([
            query.order('reported_at', { ascending: false, nullsFirst: false }).limit(20),
            supabase.from('cfg_units_assets_tags').select('operation_unit').eq('id', unitAssetTagId).maybeSingle(),
        ]);
        if (readings.error) throw readings.error;
        const last = pickLastReading((readings.data || []) as ReadingRow[], unitAssetTagId);
        return last && { ...last, unit: sector.data?.operation_unit || null };
    } catch (error) {
        console.warn('Could not fetch last recorder reading', error);
        return undefined;
    }
};
