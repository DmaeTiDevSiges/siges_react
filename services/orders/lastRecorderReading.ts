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
export const pickLastReading = (rows: ReadingRow[], unitAssetTagId: string): LastRecorderReading | null => {
    for (const row of rows) {
        const startedHere = String(row.before_unit_asset_tag_id) === unitAssetTagId;
        const endedHere = row.is_moved ? String(row.after_unit_asset_tag_id) === unitAssetTagId : startedHere;
        const value = (endedHere ? row.after_recorder : null) ?? (startedHere ? row.before_recorder : null);
        if (value !== null && value !== undefined) return { value: Number(value), at: row.reported_at };
    }
    return null;
};

/** Última marcação do setor em outro relatório; undefined se a consulta falhar. */
const fetchLastReading = async (ovaId: string, unitAssetTagId: string, reportedAt?: string): Promise<LastRecorderReading | null | undefined> => {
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
        const { data, error } = await query.order('reported_at', { ascending: false, nullsFirst: false }).limit(20);
        if (error) throw error;
        return pickLastReading((data || []) as ReadingRow[], unitAssetTagId);
    } catch (error) {
        console.warn('Could not fetch last recorder reading', error);
        return undefined;
    }
};

const fetchOperationUnit = async (unitAssetTagId: string): Promise<string | null> => {
    try {
        const { data, error } = await supabase.from('cfg_units_assets_tags').select('operation_unit').eq('id', unitAssetTagId).maybeSingle();
        if (error) throw error;
        return data?.operation_unit?.trim() || null;
    } catch (error) {
        console.warn('Could not fetch sector operation unit', error);
        return null;
    }
};

/**
 * Registrador do Setor / Posição: unidade de operação e última marcação em outro
 * relatório (`null` = nenhuma; `undefined` = não deu para saber). Falha não
 * atrapalha a abertura do relatório. `reportedAt`: só marcações anteriores
 * (relatório que já foi reportado).
 */
export const getSectorRecorder = async ({ ovaId, unitAssetTagId, reportedAt }: {
    ovaId: string;
    unitAssetTagId?: string;
    reportedAt?: string;
}): Promise<{ unit: string | null; last: LastRecorderReading | null | undefined }> => {
    if (!unitAssetTagId) return { unit: null, last: undefined };
    const [unit, last] = await Promise.all([
        fetchOperationUnit(unitAssetTagId),
        fetchLastReading(ovaId, unitAssetTagId, reportedAt),
    ]);
    return { unit, last };
};
