import { toast } from 'sonner';
import type { AvailabilityReport, AvailabilitySubmitResult } from '../../types';
import { applyReportToBase } from './availabilityBase';
import { readAvailabilityBase, saveAvailabilityBase } from './availabilityStore';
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
/** Informe gravado no servidor: a base do aparelho passa a refleti-lo. */
const reflectOnDevice = async (report: AvailabilityReport) => {
    const base = await readAvailabilityBase();
    if (base) await saveAvailabilityBase(applyReportToBase(base, report));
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
            if (result?.applied) await reflectOnDevice(a[0] as AvailabilityReport);
        },
        afterSync: async (a, h) => {
            if ((h.result as AvailabilitySubmitResult | undefined)?.applied === false) {
                toast.info('Um informe de disponibilidade ficou só no histórico: já havia um informe mais recente.', { duration: 8000 });
                return;
            }
            await reflectOnDevice(a[0] as AvailabilityReport);
        },
    },
};
