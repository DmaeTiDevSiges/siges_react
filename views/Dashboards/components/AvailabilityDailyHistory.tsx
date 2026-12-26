import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { IconButton } from '../../../components/ui/IconButton';
import { Loading } from '../../../components/ui/Loading';
import { MonthStepper } from '../../../components/ui/MonthStepper';
import { Select } from '../../../components/ui/Select';
import { useBackToClose } from '../../../hooks/useBackToClose';
import { dataService } from '../../../services/dataService';
import { buildDailySummary, type DailyCell } from '../../../utils/dailyAvailability';
import { getBrazilDateInputValue } from '../../../utils/formatters';
import { DailyAvailabilityChart } from './DailyAvailabilityChart';
import { DailyAvailabilityDayModal } from './DailyAvailabilityDayModal';
import { dayLabel, describeCell } from './dailyAvailabilityLabels';

interface AvailabilityDailyHistoryProps {
    systemParentId: string;
    sectors: { id: string; name: string }[];
    initialSectorId: string;
    /** Filtro TIPO UNIDADE do painel ([] = todos). */
    unitTypeIds: string[];
    onClose: () => void;
}

const ALL_UNITS = 'all';

const toneOf = (percentage: number | null) => {
    if (percentage === null) return 'text-fg-subtle';
    if (percentage < 70) return 'bg-danger-soft text-danger-strong dark:text-fg';
    if (percentage < 90) return 'bg-warning-soft text-warning-strong dark:text-fg';
    return 'bg-success-soft text-success-strong dark:text-fg';
};

const formatPercentage = (percentage: number | null) => (percentage === null ? '–' : `${percentage}%`);

/** Um dia na tabela: o toque abre os ativos parados. */
const DayCell: React.FC<{ row: string; cell: DailyCell; onClick: () => void }> = ({ row, cell, onClick }) => (
    <td className="p-0.5">
        <button
            type="button"
            title={describeCell(cell)}
            aria-label={`${row}, ${describeCell(cell)}`}
            onClick={onClick}
            className={`h-11 w-12 cursor-pointer rounded-lg text-xs font-semibold tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${toneOf(cell.percentage)} ${cell.isCarried ? 'border border-dashed border-fg-subtle' : ''}`}
        >
            {cell.percentage !== null && cell.isEstimated ? '~' : ''}{cell.percentage ?? '–'}{cell.percentage !== null && cell.isPartial ? '*' : ''}
        </button>
    </td>
);

/** Histórico diário: % de disponibilidade por dia do setor e de cada unidade. */
export const AvailabilityDailyHistory: React.FC<AvailabilityDailyHistoryProps> = ({ systemParentId, sectors, initialSectorId, unitTypeIds, onClose }) => {
    const today = getBrazilDateInputValue();
    const currentMonth = today.slice(0, 7);
    const [month, setMonth] = useState(currentMonth);
    const [sectorId, setSectorId] = useState(initialSectorId || sectors[0]?.id || '');
    const [unitId, setUnitId] = useState(ALL_UNITS);
    const [selected, setSelected] = useState<{ day: string; unitId?: string } | null>(null);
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
    const unitOptions = useMemo(() => [
        { value: ALL_UNITS, label: 'Todas as unidades' },
        ...buildDailySummary(typeAssets, today).units.map(u => ({ value: u.unitId, label: u.description })),
    ], [typeAssets, today]);
    // A unidade escolhida pode não existir no setor ou no mês novo: volta para todas.
    const activeUnitId = unitOptions.some(o => o.value === unitId) ? unitId : ALL_UNITS;
    const assets = useMemo(
        () => (activeUnitId === ALL_UNITS ? typeAssets : typeAssets.filter(a => a.unitId === activeUnitId)),
        [typeAssets, activeUnitId],
    );
    const summary = useMemo(() => buildDailySummary(assets, today), [assets, today]);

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
                <div className="grid grid-cols-2 gap-3">
                    <Card className="p-4">
                        <p className="text-xs text-fg-muted">Média do mês</p>
                        <p className="text-2xl font-bold tabular-nums text-fg">{formatPercentage(summary.average)}</p>
                    </Card>
                    <Card className="p-4">
                        <p className="text-xs text-fg-muted">Pior dia</p>
                        <p className="text-2xl font-bold tabular-nums text-fg">{summary.worst && `${dayLabel(summary.worst.day)} (${summary.worst.percentage}%)`}</p>
                    </Card>
                </div>

                <Card className="p-4">
                    <DailyAvailabilityChart days={summary.days} onSelectDay={day => setSelected({ day })} />
                </Card>

                <Card className="p-0">
                    <div className="overflow-x-auto">
                        <table className="border-separate border-spacing-0 text-fg">
                            <thead>
                                <tr className="text-xs text-fg-muted">
                                    <th scope="col" className="sticky left-0 z-10 min-w-32 max-w-40 bg-surface px-3 py-2 text-left sm:min-w-56 sm:max-w-72">Unidade</th>
                                    {summary.days.map(d => <th key={d.day} scope="col" className="px-0.5 py-2 text-center tabular-nums">{d.day.slice(8, 10)}</th>)}
                                    <th scope="col" className="px-3 py-2 text-right">Média</th>
                                </tr>
                            </thead>
                            <tbody>
                                {[{ unitId: undefined, description: 'Setor', cells: summary.days, average: summary.average }, ...summary.units].map(row => (
                                    <tr key={row.unitId ?? 'sector'}>
                                        <th scope="row" title={row.description} className={`sticky left-0 z-10 max-w-40 truncate bg-surface px-3 py-1 text-left text-sm sm:max-w-72 ${row.unitId ? 'font-medium' : 'font-bold'}`}>{row.description}</th>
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
        <div className="flex h-full w-full flex-1 flex-col overflow-y-auto bg-background-light p-4 dark:bg-background-dark sm:p-6">
            <div className="flex w-full flex-col gap-4">
                <div className="flex items-center gap-2">
                    <IconButton icon="arrow_back" ariaLabel="Voltar ao painel" onClick={onClose} />
                    <h2 className="text-lg font-bold text-fg">Histórico de disponibilidade</h2>
                </div>
                <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                    <MonthStepper month={month} onChange={setMonth} max={currentMonth}>{`${month.slice(5, 7)}/${month.slice(0, 4)}`}</MonthStepper>
                    <div className="w-full sm:w-56">
                        <Select pill aria-label="Setor" value={sectorId} onChange={e => setSectorId(e.target.value)} options={sectors.map(s => ({ value: s.id, label: s.name }))} />
                    </div>
                    <div className="w-full sm:w-72">
                        <Select pill aria-label="Unidade" value={activeUnitId} onChange={e => setUnitId(e.target.value || ALL_UNITS)} options={unitOptions} />
                    </div>
                </div>
                {content()}
            </div>
            <DailyAvailabilityDayModal day={selected?.day ?? null} unitId={selected?.unitId} assets={assets} onClose={() => setSelected(null)} />
        </div>
    );
};
