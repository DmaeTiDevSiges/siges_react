import React, { useState } from 'react';
import { Modal } from '../../../ui/Modal';
import { Textarea } from '../../../ui/Textarea';
import { Button } from '../../../ui/Button';

interface RecorderWaiverModalProps {
    isOpen: boolean;
    onClose: () => void;
    /** Recebe o motivo sem espaços nas pontas. */
    onConfirm: (reason: string) => void;
}

/** Motivo (obrigatório) para não informar a leitura do registrador que a posição exige. */
export const RecorderWaiverModal: React.FC<RecorderWaiverModalProps> = ({ isOpen, onClose, onConfirm }) => {
    const [reason, setReason] = useState('');

    const close = () => {
        setReason('');
        onClose();
    };

    const handleConfirm = () => {
        const text = reason.trim();
        if (!text) return;
        close();
        onConfirm(text);
    };

    return (
        <Modal isOpen={isOpen} onClose={close} title="Destravar registrador" maxWidth="sm" type="warning" draggable>
            <div className="flex flex-col gap-4 py-2">
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                    A leitura é obrigatória nesta posição. Informe por que ela não será feita.
                </p>
                <Textarea
                    label="Motivo"
                    placeholder="Ex.: visor quebrado"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    rows={3}
                    required
                />
                <div className="flex gap-3 mt-2">
                    <Button variant="secondary" fullWidth onClick={close}>Cancelar</Button>
                    <Button variant="primary" fullWidth onClick={handleConfirm} disabled={!reason.trim()}>Confirmar</Button>
                </div>
            </div>
        </Modal>
    );
};
