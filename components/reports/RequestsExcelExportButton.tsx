import React, { useState } from 'react';
import { ExcelExportUtils } from '../../utils/ExcelExportUtils';
import { dataService } from '../../services/dataService';
import { Order, OrderFilters } from '../../types';
import { toast } from 'sonner';
import { ExcelButton } from '../ui/ExcelButton';


interface RequestsExcelExportButtonProps {
    filters: OrderFilters;
    searchQuery?: string;
    filename: string;
    title?: string;
    className?: string;
    totalCount?: number;
    /** Linhas da tela: exporta exatamente estas e conta por elas, sem nova busca. */
    rows?: Order[];
}

/**
 * Botão para exportar Solicitações (SS's) para Excel buscando todos os dados filtrados
 */
export const RequestsExcelExportButton = ({
    filters,
    searchQuery = '',
    filename,
    title = "Exportar lista de SSs em Excel",
    className = "",
    totalCount,
    rows
}: RequestsExcelExportButtonProps) => {
    const [isExporting, setIsExporting] = useState(false);

    const handleExport = async () => {
        try {
            setIsExporting(true);
            const toastId = toast.loading('Buscando dados das solicitações para o Excel...');

            // Buscar todos os registros usando o método para SS
            const data = rows ?? await dataService.getUnscheduledSS({
                ...filters,
                search: searchQuery,
            });

            if (!data || data.length === 0) {
                toast.error('Nenhuma solicitação encontrada para exportar.', { id: toastId });
                setIsExporting(false);
                return;
            }

            toast.loading(`Gerando Excel com ${data.length} solicitações...`, { id: toastId });

            // Mapeamento de colunas para o Excel exclusivo para SS
            const mapping = {
                orderMask: 'SS',
                clientName: 'Cliente',
                unitDescription: 'Unidade',
                unitAssetTagDescription: 'Setor',
                unitAssetTagSubDescription: 'Sub-setor',
                requestedServices: 'Serviços Solicitados',
                requestedServicesDoc: 'Documento',
                requesterName: 'Solicitante',
                requesterTeamCode: 'Equipe Solicitante',
                requesterPhone: 'Fone Solicitante',
                contractDescription: 'Contrato',
                teamCode: 'Equipe Responsável',
                teamLeaderNameShort: 'Líder Equipe',
                statusDescription: 'Situação',
                priorityDescription: 'Prioridade',
                statusAt: 'Data Situação'
            };

            const formattedData = ExcelExportUtils.formatDataForExport(data, mapping);
            ExcelExportUtils.exportToExcel(formattedData, filename, 'Listagem de SS');

            toast.success('Excel de solicitações exportado com sucesso!', { id: toastId });
        } catch (error) {
            console.error('Erro ao exportar Excel de SS:', error);
            toast.error('Ocorreu um erro ao exportar o Excel das solicitações.');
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
