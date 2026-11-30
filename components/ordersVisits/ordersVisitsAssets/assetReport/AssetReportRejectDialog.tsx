/**
 * Janela de rejeição do relatório do ativo (fluxo novo): o revisor escolhe um motivo
 * da lista e, só no motivo "Outro", é obrigado a escrever o que precisa ser corrigido.
 */
import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { OvaRejectionReason } from '../../../../types';
import { DialogShell } from '../../../ui/DialogShell';

/** Id do motivo "Outro" em cfg_orders_visits_assets_rejection_reasons. */
export const REJECTION_REASON_OTHER_ID = 99;

interface Props {
    open: boolean;
    /** Já na ordem de exibição (sort do banco). */
    reasons: OvaRejectionReason[];
    onCancel: () => void;
    onConfirm: (reasonId: number, notes: string) => void;
    loading: boolean;
    /** Motivos ainda sendo carregados. Fora do carregamento, lista vazia = falha (mostra "Tentar novamente"). */
    reasonsLoading?: boolean;
    onRetry?: () => void;
}

const RejectDialogBody: React.FC<Omit<Props, 'open'>> = ({ reasons, onCancel, onConfirm, loading, reasonsLoading = false, onRetry }) => {
    const [reasonId, setReasonId] = useState<number | null>(null);
    const [notes, setNotes] = useState('');
    const trimmed = notes.trim();
    const needsNotes = reasonId === REJECTION_REASON_OTHER_ID;
    const valid = reasonId !== null && (!needsNotes || trimmed !== '');

    return (
        <DialogShell
            label="Rejeitar relatório"
            onClose={onCancel}
            className="fixed inset-0 z-200 flex items-center justify-center pad-safe-6 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-300"
            onClick={onCancel}
        >
            <div
                className="relative w-full max-w-sm max-h-full overflow-y-auto bg-white dark:bg-slate-900 rounded-[32px] shadow-2xl animate-in zoom-in-95 duration-300"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="p-8 pb-4">
                    <div className="w-16 h-16 bg-red-500/10 rounded-2xl flex items-center justify-center text-red-500 mx-auto mb-6">
                        <span className="material-symbols-outlined text-3xl">rebase_edit</span>
                    </div>
                    <h3 className="text-xl font-black text-slate-900 dark:text-white tracking-tight mb-2 text-center">Rejeitar Relatório</h3>
                    <p className="text-slate-500 dark:text-slate-400 text-sm font-medium leading-relaxed mb-4 text-center">
                        Escolha o motivo para que o técnico saiba o que corrigir.
                    </p>
                    {reasons.length === 0 && (reasonsLoading ? (
                        <p role="status" className="py-4 text-center text-sm font-bold text-slate-500 dark:text-slate-400">Carregando motivos...</p>
                    ) : (
                        <div role="alert" className="space-y-3 py-2 text-center">
                            <p className="text-sm font-bold text-red-600 dark:text-red-400">Não foi possível carregar os motivos. Verifique a conexão e tente novamente.</p>
                            {onRetry && (
                                <button type="button" onClick={onRetry} className="min-h-[44px] px-4 rounded-xl bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-200 text-xs font-black uppercase">
                                    Tentar novamente
                                </button>
                            )}
                        </div>
                    ))}
                    <div role="radiogroup" aria-label="Motivo da rejeição" className="space-y-2">
                        {reasons.map(r => (
                            <label
                                key={r.id}
                                className={`flex min-h-[44px] cursor-pointer items-center gap-3 rounded-2xl border px-4 py-2 text-sm font-bold transition-colors ${reasonId === r.id
                                    ? 'border-red-400 bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300'
                                    : 'border-slate-100 dark:border-slate-800 text-slate-700 dark:text-slate-200'}`}
                            >
                                <input
                                    type="radio"
                                    name="ova-rejection-reason"
                                    value={r.id}
                                    checked={reasonId === r.id}
                                    onChange={() => setReasonId(r.id)}
                                    className="accent-red-600"
                                />
                                {r.description}
                            </label>
                        ))}
                    </div>
                    <textarea
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder={needsNotes ? 'Descreva o motivo (obrigatório)...' : 'Observação (opcional)...'}
                        aria-label="Observação"
                        aria-required={needsNotes}
                        className="mt-4 w-full p-4 bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 rounded-2xl text-sm font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-red-500 transition-all min-h-[96px]"
                    />
                </div>
                <div className="p-6 pt-2 flex flex-col gap-3">
                    <button
                        type="button"
                        disabled={!valid || loading}
                        onClick={() => reasonId !== null && onConfirm(reasonId, trimmed)}
                        className="w-full py-4 bg-red-600 hover:bg-red-700 text-white font-black uppercase tracking-widest text-xs rounded-2xl shadow-lg shadow-red-500/20 transition-all active:scale-95 disabled:opacity-50"
                    >
                        {loading ? 'Processando...' : 'Confirmar Rejeição'}
                    </button>
                    <button
                        type="button"
                        onClick={onCancel}
                        className="w-full py-4 bg-slate-100 dark:bg-white/5 text-slate-500 dark:text-slate-400 font-black uppercase tracking-widest text-xs rounded-2xl transition-all active:scale-95"
                    >
                        Cancelar
                    </button>
                </div>
            </div>
        </DialogShell>
    );
};

export const AssetReportRejectDialog: React.FC<Props> = ({ open, ...rest }) => {
    if (!open) return null;
    return createPortal(<RejectDialogBody {...rest} />, document.body);
};
