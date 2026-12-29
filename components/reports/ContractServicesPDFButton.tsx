import React, { useState } from 'react';
import { pdf } from '@react-pdf/renderer';
import { toast } from 'sonner';
import { PDFButton } from '../ui/PDFButton';
import { dataService } from '../../services/dataService';
import { FileUtils } from '../../utils/FileUtils';
import { getLogoBase64, urlToBase64 } from '../../utils/PdfImageUtils';
import { getBrazilDateInputValue } from '../../utils/formatters';
import type { Contract } from '../../types';
import { ContractServicesDocument } from './ContractServicesDocument';

/** As listas de contrato usam uma imagem genérica quando a empresa não tem logo: ela não vai para o PDF. */
const realLogoUrl = (url?: string) => (url && !url.includes('via.placeholder.com') ? url : '');

export const ContractServicesPDFButton: React.FC<{ contract: Contract; count: number }> = ({ contract, count }) => {
    const [generating, setGenerating] = useState(false);

    const generate = async () => {
        if (generating) return;
        setGenerating(true);
        const toastId = toast.loading('Gerando PDF dos serviços...');
        try {
            // Busca de novo: a lista da tela pode ter edição ainda não salva.
            const [services, logoBase64, providerLogo] = await Promise.all([
                dataService.getContractServices(contract.id),
                getLogoBase64(),
                urlToBase64(realLogoUrl(contract.logoUrl)),
            ]);
            const blob = await pdf(<ContractServicesDocument contract={contract} services={services} logoBase64={logoBase64} providerLogoBase64={providerLogo ?? undefined} />).toBlob();
            const code = (contract.code || contract.id).replace(/[^\w.-]+/g, '-');
            await FileUtils.downloadFile(blob, `servicos-contrato_${code}_${getBrazilDateInputValue()}.pdf`);
            toast.success('PDF gerado com sucesso!', { id: toastId });
        } catch (error) {
            console.error('Erro ao gerar PDF dos serviços do contrato:', error);
            toast.error('Ocorreu um erro ao gerar o PDF.', { id: toastId });
        } finally {
            setGenerating(false);
        }
    };

    return <PDFButton onClick={generate} loading={generating} disabled={count === 0} count={count} title="Exportar serviços para PDF" />;
};
