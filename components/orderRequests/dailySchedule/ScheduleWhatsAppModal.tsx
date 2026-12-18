import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Modal } from '../../ui/Modal';
import { copyText } from '../../../utils/clipboard';

interface Props {
    isOpen: boolean;
    onClose: () => void;
    /** Texto montado pela programação do dia. */
    message: string;
}

/** Mostra o texto da programação do dia (editável) para copiar e colar no grupo de WhatsApp. */
export const ScheduleWhatsAppModal: React.FC<Props> = ({ isOpen, onClose, message }) => {
    const [text, setText] = useState(message);

    useEffect(() => {
        if (isOpen) setText(message);
    }, [isOpen, message]);

    const handleCopy = async () => {
        if (await copyText(text)) toast.success('Mensagem copiada. Cole no grupo do WhatsApp.');
        else toast.error('Não foi possível copiar. Selecione o texto e copie manualmente.');
    };

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            onConfirm={handleCopy}
            title="Mensagem para o WhatsApp"
            confirmLabel="Copiar mensagem"
            cancelLabel="Fechar"
            maxWidth="lg"
        >
            <div className="space-y-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                    Revise ou ajuste o texto, copie e cole no grupo.
                </p>
                <textarea
                    aria-label="Mensagem para o WhatsApp"
                    value={text}
                    onChange={e => setText(e.target.value)}
                    rows={16}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:border-primary"
                />
            </div>
        </Modal>
    );
};
