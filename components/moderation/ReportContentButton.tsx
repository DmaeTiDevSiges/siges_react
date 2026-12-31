import React, { useState } from 'react';
import { toast } from 'sonner';
import { CONTENT_REPORT_REASONS, ContentReportReason } from '../../services/moderation/contentReportService';
import { Button } from '../ui/Button';
import { FilterOptionRow } from '../ui/FilterOptionRow';
import { Modal } from '../ui/Modal';
import { Textarea } from '../ui/Textarea';

interface ReportContentButtonProps {
    /** O que é denunciado, para o leitor de tela (ex.: "mensagem de Ana"). */
    subject: string;
    /** Devolve false quando a pessoa já tinha denunciado. */
    onReport: (reason: ContentReportReason, comments: string) => Promise<boolean>;
}

/** Botão "Denunciar" com a janela de motivo (exigência do Google Play para chat e IA). */
export const ReportContentButton: React.FC<ReportContentButtonProps> = ({ subject, onReport }) => {
    const [isOpen, setIsOpen] = useState(false);
    const [reason, setReason] = useState<ContentReportReason | null>(null);
    const [comments, setComments] = useState('');
    const [isSending, setIsSending] = useState(false);

    const close = () => {
        if (isSending) return;
        setIsOpen(false);
        setReason(null);
        setComments('');
    };

    const submit = async () => {
        if (!reason || isSending) return;
        setIsSending(true);
        try {
            const isNew = await onReport(reason, comments);
            if (isNew) toast.success('Denúncia enviada aos administradores.');
            else toast.info('Você já denunciou este conteúdo.');
            setIsOpen(false);
            setReason(null);
            setComments('');
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Não foi possível enviar a denúncia.');
        } finally {
            setIsSending(false);
        }
    };

    return (
        <>
            <button
                type="button"
                aria-label={`Denunciar ${subject}`}
                onClick={() => setIsOpen(true)}
                className="relative inline-flex items-center gap-1 rounded-full px-1 py-1 text-xs font-medium text-fg-muted hover:text-fg after:absolute after:-inset-x-1 after:-inset-y-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">flag</span>
                Denunciar
            </button>

            <Modal isOpen={isOpen} onClose={close} title="Denunciar" compact closeOnBackdrop={false}>
                <div className="flex flex-col gap-4 text-left">
                    <p className="text-sm text-fg-muted">
                        Os administradores recebem o conteúdo e o seu nome. O autor não é avisado.
                    </p>
                    <div role="radiogroup" aria-label="Motivo" className="flex flex-col">
                        {CONTENT_REPORT_REASONS.map(option => (
                            <FilterOptionRow
                                key={option.id}
                                single
                                label={option.label}
                                ariaLabel={option.label}
                                checked={reason === option.id}
                                disabled={isSending}
                                onChange={() => setReason(option.id)}
                            />
                        ))}
                    </div>
                    <Textarea
                        label="Comentário (opcional)"
                        rows={3}
                        maxLength={500}
                        value={comments}
                        disabled={isSending}
                        onChange={e => setComments(e.target.value)}
                    />
                    <Button type="button" fullWidth disabled={!reason} loading={isSending} onClick={submit}>
                        Enviar denúncia
                    </Button>
                </div>
            </Modal>
        </>
    );
};
