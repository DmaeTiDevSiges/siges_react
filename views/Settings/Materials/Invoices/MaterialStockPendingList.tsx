import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { dataService } from '../../../../services/dataService';
import { useBackToClose } from '../../../../hooks/useBackToClose';
import { Button } from '../../../../components/ui/Button';
import { Loading } from '../../../../components/ui/Loading';
import { qty } from './format';

/** Lançamentos de material que aguardam nota fiscal, na ordem em que serão atendidos. */
export const MaterialStockPendingList: React.FC<{ onBack?(): void; embedded?: boolean; onOpenVisitAsset?(ovaId: string): void }> = ({ onBack, embedded = false, onOpenVisitAsset }) => {
    useBackToClose(!embedded, () => onBack?.());
    const { data: pendings = [], isLoading, isError } = useQuery({ queryKey: ['materialStockPendings'], queryFn: () => dataService.getStockPendings() });
    return (
        <div className="p-4 space-y-3">
            {!embedded && (
                <div className="flex items-center gap-3">
                    <Button size="sm" variant="secondary" onClick={onBack}>Voltar</Button>
                    <h2 className="text-lg font-black text-slate-900 dark:text-white">Pendentes de nota</h2>
                </div>
            )}
            {isLoading && <Loading overlay={!embedded} />}
            {isError && <p className="text-sm text-red-500">Erro ao carregar as pendências.</p>}
            {!isLoading && !isError && pendings.length === 0 && <p className="text-center py-8 text-sm text-slate-400">Nenhum material aguardando nota.</p>}
            {pendings.map(p => (
                <div key={p.ovamId} className="rounded-xl p-3 border border-slate-100 dark:border-slate-800 bg-white dark:bg-card-dark">
                    <p className="text-sm font-bold text-slate-900 dark:text-white">{p.materialDescription}</p>
                    <p className="text-xs text-slate-500">
                        {p.ovaId && onOpenVisitAsset
                            ? <button type="button" onClick={() => onOpenVisitAsset(p.ovaId!)} className="font-bold text-primary underline">Visita {p.visitMask || p.visitId}</button>
                            : <>Visita {p.visitMask || p.visitId}</>} · pendente {qty(p.quantity)}
                    </p>
                    {(p.assetCode || p.assetDescription) && <p className="text-xs text-fg-muted">{[p.assetCode, p.assetDescription].filter(Boolean).join(' - ')}</p>}
                </div>
            ))}
        </div>
    );
};
