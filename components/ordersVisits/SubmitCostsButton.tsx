import React, { useState } from 'react';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import { Button } from '../ui/Button';
import { SubmitCostsModal } from './SubmitCostsModal';

interface SubmitCostsButtonProps {
    visit: React.ComponentProps<typeof SubmitCostsModal>['visit'];
    userId: string;
    /** Chamado depois do envio (a tela recarrega a lista). */
    onSubmitted: () => void;
}

/** Botão do total "a enviar" no card: confirma e envia os custos para análise. */
export const SubmitCostsButton: React.FC<SubmitCostsButtonProps> = ({ visit, userId, onSubmitted }) => {
    const [isOpen, setIsOpen] = useState(false);
    const { isConnected } = useNetworkStatus();

    return (
        // O card inteiro abre a visita: cliques no botão e no modal (portal) param aqui.
        <span className="flex" onClick={(e) => e.stopPropagation()}>
            <Button
                type="button"
                size="sm"
                aria-label="Enviar para análise"
                title={isConnected ? 'Enviar para análise' : 'Envio só com internet.'}
                disabled={!isConnected}
                onClick={() => setIsOpen(true)}
                // before: área de toque de 44 px sem aumentar a linha do total.
                className="relative gap-1 before:absolute before:-inset-1 before:content-['']"
            >
                <span className="material-symbols-outlined text-[16px] leading-none" aria-hidden="true">send</span>
                Enviar
            </Button>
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
