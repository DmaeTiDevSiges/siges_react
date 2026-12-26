import React from 'react';
import { RiFileExcel2Fill } from 'react-icons/ri';
import { ExportIconButton, type ExportButtonProps } from './ExportIconButton';

/**
 * Botão Excel PADRÃO do app: igual ao `PDFButton`, em verde.
 * Todo botão de exportar planilha usa este componente.
 */
export const ExcelButton: React.FC<ExportButtonProps> = ({ title = 'Exportar Excel', ...props }) => (
    <ExportIconButton
        {...props}
        title={title}
        icon={<RiFileExcel2Fill />}
        tone="bg-success/10 dark:bg-success/20 border-success/30 text-success-strong hover:bg-success/20"
        badgeTone="bg-success-strong text-white dark:text-black"
    />
);
