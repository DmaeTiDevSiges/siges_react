import React from 'react';
import { AlertModal } from '../ui/AlertModal';

interface ConfirmDeactivateModalProps {
    /** Nome do item a desativar; nulo mantém o modal fechado. */
    name: string | null;
    /** Ex.: "o setor", "a posição". */
    kind: string;
    onClose: () => void;
    onConfirm: () => void;
}

/** Confirmação antes de desativar um item da lista geral (setores, posições). */
export const ConfirmDeactivateModal: React.FC<ConfirmDeactivateModalProps> = ({ name, kind, onClose, onConfirm }) => (
    <AlertModal
        isOpen={name !== null}
        onClose={onClose}
        title={`Desativar ${kind}?`}
        description={<><strong>{name}</strong> deixa de aparecer nas novas inclusões. Você pode reativar depois.</>}
        primaryAction={{ label: 'Desativar', variant: 'danger', onClick: onConfirm }}
        secondaryAction={{ label: 'Cancelar', onClick: onClose }}
    />
);
