import React from 'react';
import { toast } from 'sonner';
import { FaWhatsapp } from 'react-icons/fa';

import { SystemNotice } from '../../types';
import { Modal } from '../ui/Modal';
import { useNoticeMoExtraShifts } from '../../hooks/useNoticeMoExtraShifts';
import { buildNoticeWhatsAppMessage } from '../../services/core/appNoticeWhatsAppMessage';
import { copyText } from '../../utils/clipboard';
import { formatDateInBrazil } from '../../utils/formatters';

interface Props {
    notice: SystemNotice;
    isOpen: boolean;
    onClose: () => void;
}

/** Linha com o negrito do WhatsApp (`*texto*`) aplicado. */
const WhatsAppLine: React.FC<{ text: string }> = ({ text }) => (
    <>
        {text.split(/(\*[^*\n]+\*)/g).map((part, i) =>
            part.length > 2 && part.startsWith('*') && part.endsWith('*') ? (
                <strong key={i} className="font-semibold">{part.slice(1, -1)}</strong>
            ) : (
                <React.Fragment key={i}>{part}</React.Fragment>
            )
        )}
    </>
);

/**
 * Prévia do aviso como mensagem de WhatsApp. Mesmo fluxo da programação de
 * serviços: copia o texto para colar no grupo.
 */
export const NoticeWhatsAppModal: React.FC<Props> = ({ notice, isOpen, onClose }) => {
    const { shifts, isLoading } = useNoticeMoExtraShifts(notice, isOpen);
    const message = React.useMemo(() => buildNoticeWhatsAppMessage(notice, shifts), [notice, shifts]);
    const time = formatDateInBrazil(new Date(), 'time', 'pt-BR', { hour: '2-digit', minute: '2-digit' });

    const handleCopy = async () => {
        if (await copyText(message)) toast.success('Mensagem copiada. Cole no grupo do WhatsApp.');
        else toast.error('Não foi possível copiar. Selecione o texto e copie manualmente.');
    };

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            onConfirm={() => void handleCopy()}
            title={
                <span className="inline-flex items-center gap-2">
                    <FaWhatsapp className="text-[#25D366]" />
                    Mensagem para o WhatsApp
                </span>
            }
            confirmLabel="Copiar mensagem"
            cancelLabel="Fechar"
            confirmLoading={isLoading}
            confirmLoadingLabel="Carregando..."
            maxWidth="md"
        >
            <p className="mb-2 text-xs text-slate-500 dark:text-slate-400">
                Confira a mensagem, copie e cole no grupo do WhatsApp.
            </p>
            <div className="rounded-xl bg-[#efeae2] dark:bg-[#0b141a] p-3 max-h-[60vh] overflow-y-auto">
                <div className="relative ml-auto max-w-[92%] rounded-lg rounded-tr-none bg-[#d9fdd3] dark:bg-[#005c4b] px-2.5 pt-1.5 pb-1 shadow-sm">
                    <span
                        aria-hidden="true"
                        className="absolute -right-2 top-0 h-0 w-0 border-t-[10px] border-r-[10px] border-t-[#d9fdd3] dark:border-t-[#005c4b] border-r-transparent"
                    />
                    <div
                        data-testid="notice-whatsapp-preview"
                        className="whitespace-pre-wrap break-words text-[13.5px] leading-snug text-[#111b21] dark:text-[#e9edef]"
                    >
                        {message.split('\n').map((line, i) => (
                            <div key={i} className={line ? undefined : 'h-[1em]'}>
                                <WhatsAppLine text={line} />
                            </div>
                        ))}
                    </div>
                    <div className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-[#667781] dark:text-[#8696a0]">
                        <span>{time}</span>
                        <span className="material-symbols-outlined text-[14px] text-[#53bdeb]">done_all</span>
                    </div>
                </div>
            </div>
        </Modal>
    );
};
