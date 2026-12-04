import type { AssetAlert } from '../types';

/** Alertas concluídos em cada ativo da visita (chave = id do ativo da visita), para o relatório PDF. */
export const loadCompletedAlerts = async (
    assets: Array<{ id: string; assetId?: string }>,
    fetchAlerts: (assetId: string) => Promise<AssetAlert[]>,
): Promise<Record<string, AssetAlert[]>> => {
    const entries = await Promise.all(assets.map(async (asset) => {
        // Alertas são complemento: sem a leitura o relatório sai mesmo assim.
        const alerts = asset.assetId ? await fetchAlerts(asset.assetId).catch(() => []) : [];
        return [asset.id, (alerts || []).filter(a => a.isDone && !a.isDeleted && a.ovaId === asset.id)] as const;
    }));
    return Object.fromEntries(entries);
};
