import React from 'react';
import { PDFButton } from '../../../../components/ui/PDFButton';
import { r2PublicUrl } from '../../../../services/media/r2PublicUrl';

interface Props {
    filePath: string;
    invoiceNumber: string;
    iconOnly?: boolean;
}

/** Abre o arquivo anexado à nota (PDF ou imagem). */
export const InvoiceAttachmentButton: React.FC<Props> = ({ filePath, invoiceNumber, iconOnly }) => (
    <PDFButton
        iconOnly={iconOnly}
        title={`Ver PDF da NF ${invoiceNumber}`}
        onClick={() => {
            const cut = filePath.lastIndexOf('/');
            window.open(r2PublicUrl(filePath.slice(0, cut), filePath.slice(cut + 1)), '_blank', 'noopener');
        }}
    />
);
