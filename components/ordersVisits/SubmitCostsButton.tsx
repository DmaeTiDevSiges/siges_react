import React, { useState } from 'react';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import { SubmitCostsModal } from './SubmitCostsModal';

interface SubmitCostsButtonProps {
    visit: React.ComponentProps<typeof SubmitCostsModal>['visit'];
    userId: string;
    /** Chamado depois do envio (a tela recarrega a lista). */
    onSubmitted: () => void;
}

/** Ícone do total "a enviar" no card: confirma e envia os custos para análise. */
export const SubmitCostsButton: React.FC<SubmitCostsButtonProps> = ({ visit, userId, onSubmitted }) => {
    const [isOpen, setIsOpen] = useState(false);
    const { isConnected } = useNetworkStatus();

    return (
        // O card inteiro abre a visita: cliques no botão e no modal (portal) param aqui.
        <span className="flex" onClick={(e) => e.stopPropagation()}>
            <button
                type="button"
                aria-label="Enviar para análise"
                title={isConnected ? 'Enviar para análise' : 'Envio só com internet.'}
                disabled={!isConnected}
                onClick={() => setIsOpen(true)}
                // before: área de toque maior que o ícone, sem aumentar a caixa do total.
                className="relative flex items-center justify-center rounded-md hover:bg-black/5 dark:hover:bg-white/10 transition-colors before:absolute before:-inset-2.5 before:content-[''] disabled:opacity-50 disabled:cursor-not-allowed"
            >
                <span className="material-symbols-outlined text-[16px] leading-none" aria-hidden="true">receipt_long</span>
            </button>
            <SubmitCostsModal
                visit={visit}
                userId={userId}
                isOpen={isOpen}
                onClose={() => setIsOpen(false)}
                onSubmitted={onSubmitted}
            />
        </span>
    );
};
