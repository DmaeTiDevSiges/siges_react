import React, { useState } from 'react';
import { toast } from 'sonner';
import { dataService } from '../../services/dataService';

/** Recalcula a situação da SS pelas OSs dela. Só para super admin (quem usa decide se mostra). */
export const SyncStatusButton: React.FC<{ orderId: string; onSynced?: () => void }> = ({ orderId, onSynced }) => {
    const [isSyncing, setIsSyncing] = useState(false);

    const handleSync = async (e: React.MouseEvent) => {
        e.stopPropagation();
        if (isSyncing) return;
        setIsSyncing(true);
        try {
            await dataService.updateServiceRequestStatus(String(orderId));
            toast.success('Situação da SS recalculada pelas OSs');
            onSynced?.();
        } catch (err) {
            console.error('Erro ao recalc. situação da SS:', err);
            toast.error('Falha ao atualizar situação da SS');
        } finally {
            setIsSyncing(false);
        }
    };

    return (
        <button
            type="button"
            title="Recalcular situação da SS pelas OSs"
            aria-label="Recalcular situação da SS pelas OSs"
            onClick={handleSync}
            disabled={isSyncing}
            className="ml-auto w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-primary hover:bg-white/70 dark:hover:bg-slate-700/60 transition-all active:scale-90 disabled:opacity-50 disabled:cursor-wait shrink-0"
        >
            <span className={`material-symbols-outlined text-[20px] ${isSyncing ? 'animate-spin' : ''}`}>
                {isSyncing ? 'progress_activity' : 'sync'}
            </span>
        </button>
    );
};
