import React, { useState } from 'react';
import { pdf } from '@react-pdf/renderer';
import { toast } from 'sonner';
import { PDFButton } from '../ui/PDFButton';
import { FileUtils } from '../../utils/FileUtils';
import { getLogoBase64 } from '../../utils/PdfImageUtils';
import { getBrazilDateInputValue } from '../../utils/formatters';
import type { MaterialInvoice } from '../../types';
import { MaterialInvoicesDocument } from './MaterialInvoicesDocument';

export const MaterialInvoicesPDFButton: React.FC<{ invoices: MaterialInvoice[]; month: string }> = ({ invoices, month }) => {
    const [generating, setGenerating] = useState(false);

    const generate = async () => {
        if (generating || invoices.length === 0) return;
        setGenerating(true);
        const toastId = toast.loading('Gerando PDF das NFs...');
        try {
            const logoBase64 = await getLogoBase64();
            const blob = await pdf(<MaterialInvoicesDocument invoices={invoices} month={month} logoBase64={logoBase64} />).toBlob();
            await FileUtils.downloadFile(blob, `nfs-entrada_${month || 'todas'}_${getBrazilDateInputValue()}.pdf`);
            toast.success('PDF gerado com sucesso!', { id: toastId });
        } catch (error) {
            console.error('Erro ao gerar PDF das NFs:', error);
            toast.error('Ocorreu um erro ao gerar o PDF.', { id: toastId });
        } finally {
            setGenerating(false);
        }
    };

    return <PDFButton onClick={generate} loading={generating} disabled={invoices.length === 0} count={invoices.length} title="Exportar NFs para PDF" />;
};
