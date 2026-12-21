import React, { useState } from 'react';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import { RevertFinancialApprovalModal } from './RevertFinancialApprovalModal';

interface RevertFinancialApprovalButtonProps {
    visitId: string;
    onReverted: () => void;
}

/** Botão-ícone do card da visita que abre o estorno da aprovação financeira. */
export const RevertFinancialApprovalButton: React.FC<RevertFinancialApprovalButtonProps> = ({ visitId, onReverted }) => {
    const [isOpen, setIsOpen] = useState(false);
    const { isConnected } = useNetworkStatus();

    return (
        // O card inteiro abre a visita: cliques no botão e no modal (portal) param aqui.
        <span className="flex h-full" onClick={(e) => e.stopPropagation()}>
            <button
                type="button"
                aria-label="Estornar aprovação"
                title={isConnected ? 'Estornar aprovação' : 'Estorno só com internet.'}
                disabled={!isConnected}
                onClick={() => setIsOpen(true)}
                className="h-full w-[38px] shrink-0 rounded-xl flex items-center justify-center transition-all shadow-sm bg-red-600 hover:bg-red-700 text-white disabled:opacity-50 disabled:cursor-not-allowed"
            >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">undo</span>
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
