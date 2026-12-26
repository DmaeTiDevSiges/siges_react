import React from 'react';
import { FaFilePdf } from 'react-icons/fa';
import { ExportIconButton, type ExportButtonProps } from './ExportIconButton';

/**
 * Botão PDF PADRÃO do app (círculo vermelho com o ícone; a quantidade vai no badge).
 * Todo botão de exportar/baixar PDF usa este componente — não recriar o estilo nos botões de relatório.
 */
export const PDFButton: React.FC<ExportButtonProps> = ({ title = 'Exportar PDF', ...props }) => (
    <ExportIconButton
        {...props}
        title={title}
        icon={<FaFilePdf />}
        tone="bg-red-500/10 dark:bg-red-500/20 border-red-500/30 text-danger-strong hover:bg-red-500/20"
        badgeTone="bg-danger text-on-danger"
    />
);
