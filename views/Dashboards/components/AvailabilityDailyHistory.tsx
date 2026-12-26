import React, { useMemo, useState } from 'react';
import { pdf } from '@react-pdf/renderer';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { DailyAvailabilityDocument } from '../../../components/reports/DailyAvailabilityDocument';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { ExcelButton } from '../../../components/ui/ExcelButton';
import { IconButton } from '../../../components/ui/IconButton';
import { Loading } from '../../../components/ui/Loading';
import { MonthStepper } from '../../../components/ui/MonthStepper';
import { PDFButton } from '../../../components/ui/PDFButton';
import { Select } from '../../../components/ui/Select';
import { useBackToClose } from '../../../hooks/useBackToClose';
import { dataService } from '../../../services/dataService';
import { buildDailySummary, type DailyCell, type DailySummary } from '../../../utils/dailyAvailability';
import { buildDailyExcelRows } from '../../../utils/dailyAvailabilityExport';
import { ExcelExportUtils } from '../../../utils/ExcelExportUtils';
import { FileUtils } from '../../../utils/FileUtils';
import { getBrazilDateInputValue } from '../../../utils/formatters';
import { getLogoBase64 } from '../../../utils/PdfImageUtils';
import { DailyAvailabilityChart, DailyAvailabilityChartAxis } from './DailyAvailabilityChart';
import { DailyAvailabilityDayModal } from './DailyAvailabilityDayModal';
import { dayLabel, describeCell } from './dailyAvailabilityLabels';

interface AvailabilityDailyHistoryProps {
    systemParentId: string;
    sectors: { id: string; name: string }[];
    initialSectorId: string;
    /** Filtro TIPO UNIDADE do painel ([] = todos). */
    unitTypeIds: string[];
    /** Nomes dos tipos filtrados ('' = todos). */
    unitTypeLabel: string;
    onClose: () => void;
}

/** Até este número, o recorte cita as unidades pelo nome; acima, só a quantidade. */
const MAX_NAMED_UNITS = 3;

/** Mesmos limites de cor do painel. */
const toneOf = (percentage: number | null) => {
    if (percentage === null) return 'text-fg-subtle';
    if (percentage <= 50) return 'bg-danger-soft text-danger-strong dark:text-fg';
    if (percentage < 85) return 'bg-warning-soft text-warning-strong dark:text-fg';
    return 'bg-success-soft text-success-strong dark:text-fg';
};

const formatPercentage = (percentage: number | null) => (percentage === null ? '–' : `${percentage}%`);

/** Divisória entre o setor e as unidades: vai nas células, porque a tabela usa bordas separadas (coluna fixa). */
const SECTOR_DIVIDER = '[&>*]:border-b [&>*]:border-fg-subtle/50 [&>*]:pb-2 [&+tr>*]:pt-2';

const formatDay = (value: DailySummary['best']) => (value ? `${dayLabel(value.day)} (${value.percentage}%)` : '–');

/** Número do mês em cartão. O contorno é próprio: no estilo Novo o `Card` é plano e some no fundo claro. */
const SummaryCard: React.FC<{ label: string; value: string; icon: string; tone: string; className?: string }> = ({ label, value, icon, tone, className = '' }) => (
    <div role="group" aria-label={label} className={`flex items-center gap-3 rounded-card border border-fg-subtle/40 bg-surface p-3 shadow-sm sm:p-4 ${className}`}>
        {/* No celular o ícone sai, para a data e o % caberem em uma linha. */}
        <div className={`hidden h-11 w-11 shrink-0 items-center justify-center rounded-full sm:flex ${tone}`} aria-hidden="true">
            <span className="material-symbols-outlined text-[22px]">{icon}</span>
        </div>
        <div className="min-w-0">
            <p className="text-xs text-fg-muted">{label}</p>
            <p className="whitespace-nowrap text-lg font-bold tabular-nums text-fg sm:text-2xl">{value}</p>
        </div>
    </div>
);

/** Um dia na tabela: o toque abre os ativos parados. */
const DayCell: React.FC<{ row: string; cell: DailyCell; onClick: () => void }> = ({ row, cell, onClick }) => (
    <td className="p-0.5">
        <button
            type="button"
            title={describeCell(cell)}
            aria-label={`${row}, ${describeCell(cell)}`}
            onClick={onClick}
            className={`h-11 w-full cursor-pointer whitespace-nowrap rounded-lg text-xs font-semibold tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${toneOf(cell.percentage)} ${cell.isCarried ? 'border border-dashed border-fg-subtle' : ''}`}
        >
            {cell.percentage !== null && cell.isEstimated ? '~' : ''}{cell.percentage ?? '–'}{cell.percentage !== null && cell.isPartial ? '*' : ''}
        </button>
    </td>
);

/** Histórico diário: % de disponibilidade por dia do setor e de cada unidade. */
export const AvailabilityDailyHistory: React.FC<AvailabilityDailyHistoryProps> = ({ systemParentId, sectors, initialSectorId, unitTypeIds, unitTypeLabel, onClose }) => {
    const today = getBrazilDateInputValue();
    const currentMonth = today.slice(0, 7);
    const [month, setMonth] = useState(currentMonth);
    const [sectorId, setSectorId] = useState(initialSectorId || sectors[0]?.id || '');
    /** Unidades escolhidas no filtro ([] = todas). */
    const [unitIds, setUnitIds] = useState<string[]>([]);
    const [selected, setSelected] = useState<{ day: string; unitId?: string } | null>(null);
    const [exporting, setExporting] = useState<'pdf' | 'excel' | null>(null);
    useBackToClose(true, onClose);

    const { data, isError, refetch } = useQuery({
        queryKey: ['daily-availability', systemParentId, sectorId, month],
        queryFn: () => dataService.getDailyAvailability(systemParentId, sectorId, month),
        enabled: !!systemParentId && !!sectorId,
    });

    const typeAssets = useMemo(
        () => (data ?? []).filter(a => unitTypeIds.length === 0 || unitTypeIds.includes(a.unitTypeParentId ?? '')),
        [data, unitTypeIds],
    );
    const unitOptions = useMemo(
        () => buildDailySummary(typeAssets, today).units.map(u => ({ value: u.unitId, label: u.description })),
        [typeAssets, today],
    );
    // Unidade escolhida pode não existir no setor ou no mês novo: sai do recorte; sem nenhuma, valem todas.
    const activeUnits = useMemo(() => unitOptions.filter(o => unitIds.includes(o.value)), [unitOptions, unitIds]);
    const activeUnitIds = useMemo(() => activeUnits.map(u => u.value), [activeUnits]);
    const assets = useMemo(
        () => (activeUnitIds.length === 0 ? typeAssets : typeAssets.filter(a => activeUnitIds.includes(a.unitId))),
        [typeAssets, activeUnitIds],
    );
    const summary = useMemo(() => buildDailySummary(assets, today), [assets, today]);

    const monthLabel = `${month.slice(5, 7)}/${month.slice(0, 4)}`;
    const sectorName = sectors.find(s => s.id === sectorId)?.name ?? '';
    const unitScope = () => {
        if (activeUnits.length === 0 || activeUnits.length === unitOptions.length) return '';
        if (activeUnits.length > MAX_NAMED_UNITS) return `Só ${activeUnits.length} de ${unitOptions.length} unidades`;
        return `${activeUnits.length === 1 ? 'Só a unidade' : 'Só as unidades'} ${activeUnits.map(u => u.label).join(', ')}`;
    };
    // Recorte ativo: aparece na tela e nos arquivos, para ninguém ler parte do setor como o todo.
    const scopeLabel = [
        unitTypeIds.length > 0 && `Só unidades do tipo ${unitTypeLabel}`,
        unitScope(),
    ].filter(Boolean).join(' · ');
    const canExport = summary.average !== null && !exporting;
    const handleExport = async (format: 'pdf' | 'excel') => {
        const filename = `Disponibilidade_Diaria_${sectorName.replace(/[^\p{L}\p{N}]+/gu, '_')}_${month}`;
        setExporting(format);
        try {
            if (format === 'excel') {
                await ExcelExportUtils.exportToExcel(buildDailyExcelRows(summary, scopeLabel), filename, 'Disponibilidade');
            } else {
                const logoBase64 = await getLogoBase64();
                const blob = await pdf(<DailyAvailabilityDocument summary={summary} sectorName={sectorName} monthLabel={monthLabel} scopeLabel={scopeLabel} logoBase64={logoBase64} />).toBlob();
                await FileUtils.downloadFile(blob, `${filename}.pdf`);
            }
        } catch (error) {
            console.error('Erro ao exportar o histórico de disponibilidade:', error);
            toast.error('Não foi possível gerar o arquivo.');
        } finally {
            setExporting(null);
        }
    };

    const content = () => {
        if (!sectorId) return <p className="py-10 text-center text-sm text-fg-muted">Nenhum setor para mostrar neste sistema</p>;
        if (!data && isError) {
            return (
                <div className="flex flex-col items-center gap-3 py-10 text-sm text-fg-muted">
                    <p>Não foi possível carregar o histórico.</p>
                    <Button size="sm" variant="secondary" onClick={() => refetch()}>Tentar novamente</Button>
                </div>
            );
        }
        if (!data) return <Loading overlay={false} />;
        if (summary.average === null) return <p className="py-10 text-center text-sm text-fg-muted">Sem dados neste mês</p>;

        return (
            <>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <SummaryCard label="Média do mês" value={formatPercentage(summary.average)} icon="calendar_month" tone="bg-brand-soft text-brand" className="col-span-2 sm:col-span-1" />
                    <SummaryCard label="Melhor dia" value={formatDay(summary.best)} icon="trending_up" tone="bg-success-soft text-success-strong dark:text-fg" />
                    <SummaryCard label="Pior dia" value={formatDay(summary.worst)} icon="trending_down" tone="bg-danger-soft text-danger-strong dark:text-fg" />
                </div>

                <Card className="p-1!">
                    <div className="overflow-x-auto">
                        {/* Ocupa toda a largura: os dias dividem o espaço por igual e só há rolagem quando não cabem. */}
                        <table
                            className="w-full table-fixed border-separate border-spacing-0 text-fg [--unit-col:8rem] sm:[--unit-col:14rem]"
                            style={{ minWidth: `calc(var(--unit-col) + ${summary.days.length * 2.5}rem + 4rem)` }}
                        >
                            <colgroup>
                                <col className="w-(--unit-col)" />
                                {summary.days.map(d => <col key={d.day} />)}
                                <col className="w-16" />
                            </colgroup>
                            <thead>
                                {/* O gráfico divide as colunas com os dias: alinhado e na mesma rolagem. */}
                                <tr>
                                    <td className="sticky left-0 z-10 bg-surface px-3 pb-3 pt-4"><DailyAvailabilityChartAxis /></td>
                                    <td colSpan={summary.days.length} className="p-0 pb-3 pt-4">
                                        <DailyAvailabilityChart days={summary.days} onSelectDay={day => setSelected({ day })} />
                                    </td>
                                    <td />
                                </tr>
                                <tr className="text-xs text-fg-muted">
                                    <td className="sticky left-0 z-10 bg-surface" />
                                    {summary.days.map(d => <th key={d.day} scope="col" className="px-0.5 py-2 text-center tabular-nums">{d.day.slice(8, 10)}</th>)}
                                    <th scope="col" className="px-3 py-2 text-right">Média</th>
                                </tr>
                            </thead>
                            <tbody>
                                {[{ unitId: undefined, description: 'Unidades', cells: summary.days, average: summary.average }, ...summary.units].map(row => (
                                    <tr key={row.unitId ?? 'sector'} className={row.unitId ? '' : SECTOR_DIVIDER}>
                                        <th scope="row" title={row.description} className={`sticky left-0 z-10 truncate bg-surface px-3 py-1 text-left text-sm ${row.unitId ? 'font-medium' : 'font-bold'}`}>{row.description}</th>
                                        {row.cells.map(cell => (
                                            <DayCell key={cell.day} row={row.description} cell={cell} onClick={() => setSelected({ day: cell.day, unitId: row.unitId })} />
                                        ))}
                                        <td className="px-3 py-1 text-right text-sm font-bold tabular-nums">{formatPercentage(row.average)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </Card>

                <div className="flex flex-col gap-1 text-xs text-fg-muted">
                    <p>Borda tracejada: sem informe novo no dia, vale a última situação · ~ estimado com o primeiro peso registrado · * parcial, dia em andamento · – sem dados</p>
                    <p>Percentual pelo peso de cada ativo no fim do dia; pode diferir do cartão do painel.</p>
                </div>
            </>
        );
    };

    return (
        <div className="flex h-full w-full flex-1 flex-col overflow-y-auto bg-background-light p-3 dark:bg-background-dark sm:p-4">
            <div className="flex w-full flex-col gap-4">
                <div className="flex items-center gap-2">
                    <IconButton icon="arrow_back" ariaLabel="Voltar ao painel" onClick={onClose} />
                    <h2 className="text-lg font-bold text-fg">Histórico de disponibilidade</h2>
                </div>
                <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                    <MonthStepper month={month} onChange={setMonth} max={currentMonth}>{monthLabel}</MonthStepper>
                    <div className="w-full sm:w-56">
                        <Select pill aria-label="Setor" value={sectorId} onChange={e => setSectorId(e.target.value)} options={sectors.map(s => ({ value: s.id, label: s.name }))} />
                    </div>
                    <div className="w-full sm:w-72">
                        <Select pill multiple clearable aria-label="Unidades" placeholder="Todas as unidades" value={activeUnitIds} onChange={e => setUnitIds(e.target.value)} options={unitOptions} />
                    </div>
                    <div className="flex gap-2 sm:ml-auto">
                        <PDFButton onClick={() => handleExport('pdf')} loading={exporting === 'pdf'} disabled={!canExport} />
                        <ExcelButton onClick={() => handleExport('excel')} loading={exporting === 'excel'} disabled={!canExport} />
                    </div>
                </div>
                {scopeLabel && <p className="text-sm text-fg-muted">{scopeLabel}</p>}
                {content()}
            </div>
            <DailyAvailabilityDayModal day={selected?.day ?? null} unitId={selected?.unitId} assets={assets} onClose={() => setSelected(null)} />
        </div>
    );
};
