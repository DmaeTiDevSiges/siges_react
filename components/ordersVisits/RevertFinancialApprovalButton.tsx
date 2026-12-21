import React, { useState } from 'react';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import { RevertFinancialApprovalModal } from './RevertFinancialApprovalModal';

interface RevertFinancialApprovalButtonProps {
    visitId: string;
    onReverted: () => void;
}

/** Ícone ↶ (no lugar do ✓ de aprovado, no total do card) que abre o estorno da aprovação financeira. */
export const RevertFinancialApprovalButton: React.FC<RevertFinancialApprovalButtonProps> = ({ visitId, onReverted }) => {
    const [isOpen, setIsOpen] = useState(false);
    const { isConnected } = useNetworkStatus();

    return (
        // O card inteiro abre a visita: cliques no botão e no modal (portal) param aqui.
        <span className="flex" onClick={(e) => e.stopPropagation()}>
            <button
                type="button"
                aria-label="Estornar aprovação"
                title={isConnected ? 'Estornar aprovação' : 'Estorno só com internet.'}
                disabled={!isConnected}
                onClick={() => setIsOpen(true)}
                className="flex items-center justify-center rounded-md text-red-600 hover:text-red-700 hover:bg-red-500/10 dark:text-red-400 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
                <span className="material-symbols-outlined text-[16px] leading-none" aria-hidden="true">undo</span>
            </button>
            <RevertFinancialApprovalModal
                visitId={visitId}
                isOpen={isOpen}
                onClose={() => setIsOpen(false)}
                onReverted={onReverted}
            />
        </span>
    );
};
