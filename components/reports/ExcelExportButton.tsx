import React, { useState } from 'react';
import { ExcelExportUtils } from '../../utils/ExcelExportUtils';
import { dataService } from '../../services/dataService';
import { Order, OrderFilters } from '../../types';
import { toast } from 'sonner';
import { ExcelButton } from '../ui/ExcelButton';
import { formatDateTimeCompact } from '../../utils/formatters';


interface ExcelExportButtonProps {
    filters: OrderFilters;
    searchQuery?: string;
    filename: string;
    title?: string;
    className?: string;
    totalCount?: number;
    /** Linhas da tela: exporta exatamente estas e conta por elas, sem nova busca. */
    rows?: Order[];
    fetchData?: (opts: any) => Promise<{ data: any[]; total: number }>;
}

/**
 * Botão para exportar listagens para Excel buscando todos os dados filtrados
 */
export const ExcelExportButton = ({
    filters,
    searchQuery = '',
    filename,
    title = "Exportar lista de OSs em Excel",
    className = "",
    totalCount,
    rows,
    fetchData
}: ExcelExportButtonProps) => {
    const [isExporting, setIsExporting] = useState(false);

    const handleExport = async () => {
        try {
            setIsExporting(true);
            const toastId = toast.loading('Buscando dados para o Excel...');

            const fetchFn = fetchData || ((opts: any) => dataService.getOrdersFilters(opts));
            const result = rows ? { data: rows } : await fetchFn({
                ...filters,
                search: searchQuery,
                page: 0,
                pageSize: 1000
            });

            if (!result.data || result.data.length === 0) {
                toast.error('Nenhum dado encontrado para exportar.', { id: toastId });
                setIsExporting(false);
                return;
            }

            toast.loading(`Gerando Excel com ${result.data.length} registros...`, { id: toastId });

            const reportRows = result.data.map((o: any) => ({
                ...o,
                requesterInfo: o.requesterName || o.requesterNameShort || '-',
                requestedAtFormatted: formatDateTimeCompact(o.requestedAt || o.date || o.createdAt)
            }));

            // Mapeamento de colunas para o Excel (unidade_nome etc.)
            const mapping = {
                orderMask: 'OS',
                clientName: 'Cliente',
                unitDescription: 'Unidade',
                unitAssetTagDescription: 'Setor',
                unitAssetTagSubDescription: 'Sub-setor',
                requestedServices: 'Serviços a realizar',
                requestedServicesDoc: 'Documento',
                requesterInfo: 'Solicitante',
                requestedAtFormatted: 'Solicitação',
                requesterTeamCode: 'Equipe Solicitante',
                requesterPhone: 'Fone Solicitante',
                contractDescription: 'Contrato',
                teamCode: 'Equipe',
                teamLeaderNameShort: 'Líder',
                statusDescription: 'Situação',
                priorityDescription: 'Prioridade',
                statusAt: 'Data Situação'
            };

            const formattedData = ExcelExportUtils.formatDataForExport(reportRows, mapping);
            await ExcelExportUtils.exportToExcel(formattedData, filename, 'Listagem');

            toast.success('Excel exportado com sucesso!', { id: toastId });
        } catch (error) {
            console.error('Erro ao exportar Excel:', error);
            toast.error('Ocorreu um erro ao exportar o Excel.');
        } finally {
            setIsExporting(false);
        }
    };

    return (
        <ExcelButton
            onClick={handleExport}
            loading={isExporting}
            count={rows ? rows.length : totalCount}
            title={title}
            className={className}
        />
    );
};
