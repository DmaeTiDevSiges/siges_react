import { useState } from 'react';
import { toast } from 'sonner';
import { dataService } from '../services/dataService';
import type { OrderVisitAssetSwapSummary } from '../services/orders/visitsService';
import type { Asset } from '../types';

/**
 * Trocar o ativo do relatório por outro (OrderVisitAssetReport): abre a página de
 * busca, mostra o que vai mudar (prévia do banco), troca e recarrega o relatório.
 * Em caso de falha mostra o motivo (ou "Erro ao trocar ativo") e mantém a página.
 */
export const useReportSwap = (
    assetId: string,
    /** Grava o que ainda está na fila do relatório: a troca parte do que está no banco. */
    flushPending: () => Promise<unknown>,
    reload: () => Promise<void> | void,
) => {
    const [showSwapPage, setShowSwapPage] = useState(false);
    const [isSwapping, setIsSwapping] = useState(false);
    const [pendingSwap, setPendingSwap] = useState<{ asset: Asset; summary: OrderVisitAssetSwapSummary } | null>(null);

    const run = async (action: () => Promise<void>) => {
        try {
            setIsSwapping(true);
            await action();
        } catch (error: any) {
            console.error('Error swapping asset:', error);
            toast.error(error?.message || 'Erro ao trocar ativo');
        } finally {
            setIsSwapping(false);
        }
    };

    /** Ativo escolhido na busca: confere os bloqueios e abre a confirmação. */
    const handleSelectSwapAsset = (newAsset: Asset) => run(async () => {
        await flushPending();
        const summary = await dataService.previewOrderVisitAssetSwap(assetId, newAsset.id);
        setPendingSwap({ asset: newAsset, summary });
    });

    const handleConfirmSwap = () => run(async () => {
        if (!pendingSwap) return;
        await dataService.changeOrderVisitAsset(assetId, pendingSwap.asset.id);
        toast.success('Ativo alterado com sucesso!');
        setPendingSwap(null);
        setShowSwapPage(false);
        reload();
    });

    const cancelSwap = () => setPendingSwap(null);

    return { showSwapPage, setShowSwapPage, isSwapping, pendingSwap, handleSelectSwapAsset, handleConfirmSwap, cancelSwap };
};
