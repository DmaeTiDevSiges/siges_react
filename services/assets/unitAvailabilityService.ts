import { supabase } from '../core/supabase';
import { r2PublicUrl } from '../media/r2PublicUrl';
import type { AvailabilityReport, AvailabilitySubmitResult } from '../../types';
import { assetTagsService } from './assetTagsService';
import { assetAvailabilityNotificationService } from './assetAvailabilityNotificationService';
import { markNoticeSent, noticeAlreadySent } from './sentAvailabilityNotices';

const MISSING_FUNCTION_MESSAGE =
    'O banco ainda não tem a função de disponibilidade sem internet (migration 20261207).';
const CASCADE_MESSAGE =
    'Este setor está indisponível em cascata pelo setor pai. Informe a disponibilidade pelo setor pai para liberar todos os setores filhos.';

const codedError = (message: string, code: string) => Object.assign(new Error(message), { code });

const rpcPayload = (r: AvailabilityReport) => ({
    p_unit_asset_tag_id: parseInt(r.unitAssetTagId),
    p_is_available: r.isAvailable,
    p_reason_id: r.reasonId ? parseInt(r.reasonId) : null,
    p_comments: r.comments || null,
    p_reported_by_id: parseInt(r.reportedById),
    p_file_path: null,
    p_file_name: null,
    p_unit_id: r.unitId,
    p_asset_tag_id: r.assetTagId,
    p_asset_tag_sub_id: r.assetTagSubId || null,
    p_operation_record: null,
    p_reported_at: r.reportedAt,
    p_reported_latitude: r.reportedLatitude,
    p_reported_longitude: r.reportedLongitude,
    p_unit_latitude: r.unitLatitude,
    p_unit_longitude: r.unitLongitude,
    p_unit_reported_distance: r.unitReportedDistance,
    p_provider_company_id: r.providerCompanyId ?? null,
    p_is_web: r.isWeb,
});

/** Grava o informe. Reenviar o mesmo `offlineUuid` não cria outro registro. */
const saveReport = async (report: AvailabilityReport): Promise<AvailabilitySubmitResult> => {
    const { data, error } = await supabase.rpc('assets_available_offline', {
        p_offline_uuid: report.offlineUuid,
        p_is_offline: report.queued === true,
        p_payload: rpcPayload(report),
    });

    if (!error) {
        const result = data as { id: number; applied: boolean };
        return { id: Number(result.id), applied: result.applied !== false };
    }

    if (error.message?.includes('NODE_UNDER_CASCADE')) {
        // Na fila vira "Recusada" (SG409) na tela de pendências.
        throw codedError(CASCADE_MESSAGE, report.queued ? 'SG409' : 'NODE_UNDER_CASCADE');
    }

    if (error.code === 'PGRST202' || error.code === '42883') {
        if (report.queued) throw codedError(MISSING_FUNCTION_MESSAGE, error.code);
        // Banco ainda sem a migration: informe com internet segue como antes.
        const id = await assetTagsService.updateUnitAssetTagAvailability(report.unitAssetTagId, {
            isAvailable: report.isAvailable,
            reasonId: report.reasonId,
            comments: report.comments,
            reportedById: report.reportedById,
            images: [],
            unitId: report.unitId,
            assetTagId: report.assetTagId,
            assetTagSubId: report.assetTagSubId,
            reportedLatitude: report.reportedLatitude,
            reportedLongitude: report.reportedLongitude,
            unitLatitude: report.unitLatitude,
            unitLongitude: report.unitLongitude,
            unitReportedDistance: report.unitReportedDistance,
            providerCompanyId: report.providerCompanyId,
            isWeb: report.isWeb,
        });
        return { id, applied: true };
    }

    throw error;
};

export const unitAvailabilityService = {
    /**
     * Envio completo de um informe (com internet ou vindo da fila): registro,
     * foto, vínculo da foto e mensagem de WhatsApp. Informe antigo (`applied`
     * falso) fica só no histórico e não envia mensagem.
     */
    async submitUnitAvailability(report: AvailabilityReport, photo?: File | null): Promise<AvailabilitySubmitResult> {
        const result = await saveReport(report);

        let imageUrl = '';
        if (photo && result.id) {
            const { path, filename } = await assetTagsService.uploadAssetAvailableImageAfterInsert(result.id, report.unitId, photo);
            await assetTagsService.updateUnitAssetTagImageRefs(parseInt(report.unitAssetTagId), result.id, path, filename);
            imageUrl = r2PublicUrl(path, filename);
        }

        if (result.applied && report.notification && !noticeAlreadySent(report.offlineUuid)) {
            try {
                await assetAvailabilityNotificationService.sendAvailabilityMessage({ ...report.notification, imageUrl });
                markNoticeSent(report.offlineUuid);
            } catch (error) {
                console.error('Falha ao enviar notificação WhatsApp:', error);
            }
        }

        return result;
    },
};
