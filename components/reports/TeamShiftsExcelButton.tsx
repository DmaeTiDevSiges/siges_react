import React, { useState } from 'react';
import { toast } from 'sonner';
import { ExcelExportUtils } from '../../utils/ExcelExportUtils';
import { TeamShiftsReportRow } from './TeamShiftsDocument';
import { ExcelButton } from '../ui/ExcelButton';

interface TeamShiftsExcelButtonProps {
    rows: TeamShiftsReportRow[];
    filename?: string;
    className?: string;
    totalCount?: number;
}

/**
 * Botão que exporta a apuração mensal de turnos/ociosidade das equipes para Excel.
 */
export const TeamShiftsExcelButton = ({
    rows,
    filename = 'ociosidade-equipes',
    className = '',
    totalCount,
}: TeamShiftsExcelButtonProps) => {
    const [isExporting, setIsExporting] = useState(false);

    const handleExport = async () => {
        if (!rows || rows.length === 0) {
            toast.error('Nenhuma equipe disponível para exportar.');
            return;
        }

        try {
            setIsExporting(true);
            const toastId = toast.loading(`Gerando Excel com ${rows.length} equipe(s)...`);

            const mapping = {
                teamCode: 'Código',
                teamName: 'Equipe',
                normalShifts: 'Turnos Normais',
                extraShifts: 'Turnos Extras',
                businessDays: 'Dias Úteis',
                approvedVisitHours: 'Visitas Aprovadas (h)',
                availableHours: 'Disponível (h)',
                idlePercent: 'Ociosidade (%)',
                note: 'Observação',
            };

            const formattedData = ExcelExportUtils.formatDataForExport(rows as any[], mapping);
            await ExcelExportUtils.exportToExcel(formattedData, filename, 'Ociosidade');

            toast.success('Excel exportado com sucesso!', { id: toastId });
        } catch (error) {
            console.error('Erro ao exportar Excel de ociosidade:', error);
            toast.error('Ocorreu um erro ao exportar o Excel.');
        } finally {
            setIsExporting(false);
        }
    };

    return (
        <ExcelButton
            onClick={handleExport}
            loading={isExporting}
            count={totalCount}
            title="Exportar apuração de ociosidade em Excel"
            className={className}
        />
    );
};
