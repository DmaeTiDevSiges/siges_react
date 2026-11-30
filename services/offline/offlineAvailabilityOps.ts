import { toast } from 'sonner';
import type { AvailabilityReport, AvailabilitySubmitResult } from '../../types';
import { applyReportToBase } from './availabilityBase';
import { updateAvailabilityBase } from './availabilityStore';
import { refreshUnitOnDevice } from './unitStatusRefresh';
import { compressForOffline, saveOfflineFile } from './offlineFiles';
import type { OfflineOpSpec } from './offlineOps';

/**
 * Informe de disponibilidade sem internet.
 *
 * Na fila vão o informe (com o identificador e o horário do toque) e a foto
 * guardada no aparelho. As telas aplicam os informes pendentes na leitura
 * (offlineAvailabilityReads); por isso não há alteração local ao enfileirar.
 * Informes da mesma unidade saem em ordem: um erro segura os seguintes; um
 * recusado (setor bloqueado) não — o servidor confere cada um.
 */
/**
 * Informe enviado: a unidade no aparelho passa a ser a do servidor. Sem a
 * resposta dele, o informe aceito é aplicado sobre a cópia.
 */
const reflectOnDevice = async (report: AvailabilityReport, applied: boolean) => {
    if (await refreshUnitOnDevice(String(report.unitId))) return;
    if (applied) await updateAvailabilityBase(base => applyReportToBase(base, report));
};

export const OFFLINE_AVAILABILITY_OPS: Record<string, OfflineOpSpec> = {
    // submitUnitAvailability(report, photo?) → { id, applied, queued? }
    submitUnitAvailability: {
        entityKey: a => `availability:unit:${(a[0] as AvailabilityReport)?.unitId}`,
        skipLocalOnOnline: true,
        releasesOnConflict: true,
        prepareArgs: async a => {
            const [report, photo] = [a[0] as AvailabilityReport, a[1] as Blob | null | undefined];
            let ref: unknown = null;
            if (photo) {
                const { blob, ext } = await compressForOffline(photo);
                ref = (await saveOfflineFile(`availability_${report.offlineUuid}.${ext}`, blob, 'file')).ref;
            }
            return [{ ...report, queued: true }, ref];
        },
        applyLocal: async () => ({ id: 0, applied: false, queued: true }),
        afterOnline: async (_ctx, a, result: AvailabilitySubmitResult | undefined) => {
            await reflectOnDevice(a[0] as AvailabilityReport, !!result?.applied);
        },
        afterSync: async (a, h) => {
            const applied = (h.result as AvailabilitySubmitResult | undefined)?.applied !== false;
            if (!applied) {
                toast.info('Um informe de disponibilidade ficou só no histórico: já havia um informe mais recente.', { duration: 8000 });
            }
            await reflectOnDevice(a[0] as AvailabilityReport, applied);
        },
    },
};
