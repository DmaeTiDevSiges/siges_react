import React, { useState } from 'react';
import { PDFDownloadLink, pdf } from '@react-pdf/renderer';
import { OrdersListDocument } from './OrdersListDocument';
import { PDFButton } from '../ui/PDFButton';
import { HiOutlineDotsCircleHorizontal } from 'react-icons/hi';
import { dataService } from '../../services/dataService';
import { Order, OrderFilters } from '../../types';
import { toast } from 'sonner';
import { FileUtils } from '../../utils/FileUtils';
import { getLogoBase64 } from '../../utils/PdfImageUtils';
import { loadJobDirectory } from '../../services/companies/jobDirectory';
import { leaderJobCodes } from '../../utils/companyJobs';


interface OrdersListPDFButtonProps {
    filters: OrderFilters;
    searchQuery?: string;
    filename?: string;
    className?: string;
    totalCount?: number;
    /** Linhas da tela: exporta exatamente estas e conta por elas, sem nova busca. */
    rows?: Order[];
    fetchData?: (opts: any) => Promise<{ data: any[]; total: number }>;
}

/**
 * Botão que busca TODOS os dados baseados nos filtros atuais antes de gerar o PDF
 * Isso resolve o problema de exportar apenas o que está "carregado" na tela (lazy loading/infinite scroll)
 */
export const OrdersListPDFButton = ({
    filters,
    searchQuery = '',
    filename = 'relatorio-os',
    className = "",
    totalCount,
    rows,
    fetchData
}: OrdersListPDFButtonProps) => {
    const [isGenerating, setIsGenerating] = useState(false);

    const handleDownload = async () => {
        try {
            setIsGenerating(true);
            const toastId = toast.loading('Buscando dados para o relatório...');

            const fetchFn = fetchData || ((opts: any) => dataService.getOrdersFilters(opts));
            const result = rows ? { data: rows } : await fetchFn({
                ...filters,
                search: searchQuery,
                page: 0,
                pageSize: 1000
            });

            if (!result.data || result.data.length === 0) {
                toast.error('Nenhum dado encontrado para os filtros atuais.', { id: toastId });
                setIsGenerating(false);
                return;
            }

            toast.loading(`Gerando PDF com ${result.data.length} registros...`, { id: toastId });

            // Gerar o PDF usando a API imperativa do @react-pdf/renderer
            const logoBase64 = await getLogoBase64();
            const leaderJobs = leaderJobCodes(result.data, await loadJobDirectory());
            const doc = <OrdersListDocument orders={result.data} logoBase64={logoBase64} leaderJobs={leaderJobs} />;
            const blob = await pdf(doc).toBlob();

            // Salvar o arquivo usando FileUtils
            await FileUtils.downloadFile(blob, `${filename}.pdf`);

            toast.success('PDF gerado com sucesso!', { id: toastId });
        } catch (error) {
            console.error('Erro ao gerar PDF:', error);
            toast.error('Ocorreu um erro ao gerar o PDF.');
        } finally {
            setIsGenerating(false);
        }
    };

    return (
        <PDFButton
            onClick={handleDownload}
            loading={isGenerating}
            title={"Exportar lista de OSs em PDF"}
            count={rows ? rows.length : totalCount}
            className={className}
        />
    );
};
