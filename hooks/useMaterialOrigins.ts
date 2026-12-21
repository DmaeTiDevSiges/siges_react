import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { dataService } from '../services/dataService';
import type { LaunchOrigin, MaterialInvoice } from '../types';

/**
 * De quais notas saiu cada material lançado, e a nota aberta no modal.
 * Sem internet, a origem só some. Origem e nota abrem para quem vê a visita.
 */
export const useMaterialOrigins = (materialRowIds: string[]) => {
    const [origins, setOrigins] = useState<LaunchOrigin[]>([]);
    const loadOrigins = useCallback(async (ids: string[], merge = false) => {
        try {
            const found = await dataService.getLaunchOrigins(ids.filter(id => !id.startsWith('tmp:')));
            setOrigins(prev => (merge ? [...prev.filter(o => !ids.includes(o.ovamId)), ...(found || [])] : found || []));
        } catch {
            setOrigins(prev => (merge ? prev.filter(o => !ids.includes(o.ovamId)) : []));
        }
    }, []);
    const idsKey = materialRowIds.join(',');
    useEffect(() => {
        if (idsKey) void loadOrigins(idsKey.split(','));
    }, [idsKey, loadOrigins]);

    const [openInvoice, setOpenInvoice] = useState<MaterialInvoice | null>(null);
    const showInvoice = async (invoiceId: string) => {
        try {
            const found = await dataService.getLaunchInvoice(invoiceId);
            if (found) setOpenInvoice(found);
            else toast.error('Nota não encontrada.');
        } catch {
            toast.error('Erro ao abrir a nota');
        }
    };

    return {
        origins,
        /** Relê só estes lançamentos (ex.: depois de mudar a quantidade). */
        refreshOrigins: useCallback((ids: string[]) => loadOrigins(ids, true), [loadOrigins]),
        openInvoice,
        showInvoice,
        closeInvoice: () => setOpenInvoice(null),
    };
};
