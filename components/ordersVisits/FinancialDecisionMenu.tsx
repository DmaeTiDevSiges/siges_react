import React, { useEffect, useRef, useState } from 'react';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import { ApproveFinancialModal } from './ApproveFinancialModal';
import { RejectFinancialModal } from './RejectFinancialModal';

interface FinancialDecisionMenuProps {
    visit: { id: string; servicesValue?: number; materialsValue?: number; vehiclesValue?: number };
    userId: string;
    /** Chamado depois de aprovar ou rejeitar (a tela recarrega a lista). */
    onDone: () => void;
}

/**
 * Ícone ⏳ do total em análise que abre um menu com Aprovar e Rejeitar.
 * Usa as mesmas confirmações da aba Financeiro (ApproveFinancialModal e
 * RejectFinancialModal). Nenhum clique aqui abre a visita.
 */
export const FinancialDecisionMenu: React.FC<FinancialDecisionMenuProps> = ({ visit, userId, onDone }) => {
    const { isConnected } = useNetworkStatus();
    const [menuOpen, setMenuOpen] = useState(false);
    const [dialog, setDialog] = useState<'approve' | 'reject' | null>(null);
    const rootRef = useRef<HTMLSpanElement>(null);

    // Fecha o menu com Esc ou clique fora.
    useEffect(() => {
        if (!menuOpen) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
        const onPointer = (e: MouseEvent) => {
            if (rootRef.current && !rootRef.current.contains(e.target as Node)) setMenuOpen(false);
        };
        document.addEventListener('keydown', onKey);
        document.addEventListener('mousedown', onPointer);
        return () => {
            document.removeEventListener('keydown', onKey);
            document.removeEventListener('mousedown', onPointer);
        };
    }, [menuOpen]);

    const choose = (next: 'approve' | 'reject') => {
        setMenuOpen(false);
        setDialog(next);
    };

    return (
        // O card inteiro abre a visita: cliques no botão, no menu e nos modais (portal) param aqui.
        <span ref={rootRef} className="relative flex" onClick={(e) => e.stopPropagation()}>
            <button
                type="button"
                aria-label="Aprovar ou rejeitar custos"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                title={isConnected ? 'Aprovar ou rejeitar custos' : 'Aprovar ou rejeitar só com internet.'}
                disabled={!isConnected}
                onClick={() => setMenuOpen(open => !open)}
                className="flex items-center justify-center rounded-md hover:bg-black/5 dark:hover:bg-white/10 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
                <span className="material-symbols-outlined text-[16px] leading-none" aria-hidden="true">hourglass_top</span>
            </button>

            {menuOpen && (
                <div
                    role="menu"
                    className="absolute right-0 bottom-full mb-1 z-20 min-w-[140px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1"
                >
                    <button
                        type="button"
                        role="menuitem"
                        onClick={() => choose('approve')}
                        className="w-full flex items-center gap-2 px-3 py-2 text-left text-xs font-bold text-green-700 dark:text-green-400 hover:bg-green-50 dark:hover:bg-green-500/10"
                    >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">check_circle</span>
                        Aprovar
                    </button>
                    <button
                        type="button"
                        role="menuitem"
                        onClick={() => choose('reject')}
                        className="w-full flex items-center gap-2 px-3 py-2 text-left text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10"
                    >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">cancel</span>
                        Rejeitar
                    </button>
                </div>
            )}

            <ApproveFinancialModal
                visit={visit}
                userId={userId}
                isOpen={dialog === 'approve'}
                onClose={() => setDialog(null)}
                onApproved={onDone}
            />
            <RejectFinancialModal
                visitId={visit.id}
                userId={userId}
                isOpen={dialog === 'reject'}
                onClose={() => setDialog(null)}
                onRejected={onDone}
            />
        </span>
    );
};
