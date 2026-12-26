import React from 'react';
import { FaWhatsapp } from 'react-icons/fa';
import { ExportIconButton, type ExportButtonProps } from './ExportIconButton';

/**
 * Botão WhatsApp PADRÃO do app: igual ao `PDFButton`, em verde.
 * Todo botão que abre ou envia mensagem para o WhatsApp usa este componente.
 */
export const WhatsAppButton: React.FC<ExportButtonProps> = ({ title = 'Mensagem para o WhatsApp', ...props }) => (
    <ExportIconButton
        {...props}
        title={title}
        icon={<FaWhatsapp />}
        tone="bg-success/10 dark:bg-success/20 border-success/30 text-success hover:bg-success/20"
        badgeTone="bg-success-strong text-white dark:text-black"
    />
);
