/**
 * Janela de escolha da sessão de edição da revisão/aprovação (fluxo novo):
 * "revisão em andamento" (Continuar / Descartar alterações) e "sair da tela"
 * (Descartar alterações / Continuar editando / Sair e continuar depois).
 * Mais de dois botões, por isso não usa o Modal padrão.
 */
import React from 'react';
import { createPortal } from 'react-dom';
import { DialogShell } from '../../../ui/DialogShell';

export interface SessionDialogAction {
    label: string;
    onClick: () => void;
    variant?: 'primary' | 'danger' | 'neutral';
    disabled?: boolean;
}

interface Props {
    open: boolean;
    title: string;
    message: string;
    actions: SessionDialogAction[];
    /** Esc, voltar do Android e toque fora: deve ser a opção que não perde nada. */
    onClose: () => void;
    loading?: boolean;
}

const variantClass: Record<NonNullable<SessionDialogAction['variant']>, string> = {
    primary: 'bg-indigo-500 hover:bg-indigo-600 text-white shadow-lg shadow-indigo-500/20',
    danger: 'bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20',
    neutral: 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300',
};

export const AssetReportSessionDialog: React.FC<Props> = ({ open, title, message, actions, onClose, loading = false }) => {
    if (!open) return null;
    return createPortal(
        <DialogShell
            label={title}
            onClose={onClose}
            className="fixed inset-0 z-200 flex items-center justify-center pad-safe-6 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-300"
            onClick={onClose}
        >
            <div
                className="relative w-full max-w-sm bg-white dark:bg-slate-900 rounded-[32px] shadow-2xl animate-in zoom-in-95 duration-300"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="p-8 pb-4 text-center">
                    <div className="w-16 h-16 bg-amber-500/10 rounded-2xl flex items-center justify-center text-amber-600 mx-auto mb-6">
                        <span className="material-symbols-outlined text-3xl">edit_note</span>
                    </div>
                    <h3 className="text-xl font-black text-slate-900 dark:text-white tracking-tight mb-2">{title}</h3>
                    <p className="text-slate-500 dark:text-slate-400 text-sm font-medium leading-relaxed">{message}</p>
                </div>
                <div className="p-6 pt-2 flex flex-col gap-3">
                    {actions.map(a => (
                        <button
                            key={a.label}
                            type="button"
                            disabled={loading || !!a.disabled}
                            onClick={a.onClick}
                            className={`w-full min-h-[48px] py-3 rounded-2xl text-xs font-black uppercase tracking-widest transition-all active:scale-95 disabled:opacity-60 ${variantClass[a.variant ?? 'neutral']}`}
                        >
                            {a.label}
                        </button>
                    ))}
                </div>
            </div>
        </DialogShell>,
        document.body,
    );
};
