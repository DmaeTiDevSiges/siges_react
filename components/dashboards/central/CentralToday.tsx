import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { dataService } from '../../../services/dataService';
import { getBrazilDateInputValue } from '../../../utils/formatters';
import { fieldSummary, type CentralSchedule } from '../../../utils/managementCentral';
import { Card } from '../../ui/Card';
import { Skeleton } from '../../ui/Skeleton';
import { BlockError } from './CentralAlerts';

interface CentralTodayProps {
    user: { id: string; isAdminSuper: boolean };
    showSchedule: boolean;
    showField: boolean;
    refetchInterval: number;
    onOpenVisit: (visitId: string) => void;
}

/** Bloco "Hoje": programação do dia e equipes em visita. */
export const CentralToday: React.FC<CentralTodayProps> = ({ user, showSchedule, showField, refetchInterval, onOpenVisit }) => {
    const today = getBrazilDateInputValue();
    const teams = useQuery({
        queryKey: ['management-central', 'teams', user.id],
        queryFn: () => dataService.getCentralTeamsTotal(user),
        enabled: showField,
    });
    const schedule = useQuery({
        queryKey: ['management-central', 'schedule', user.id, today],
        queryFn: () => dataService.getCentralSchedule(today),
        enabled: showSchedule,
        refetchInterval,
    });
    const field = useQuery({
        queryKey: ['management-central', 'field', user.id],
        queryFn: () => dataService.getCentralVisitsInProgress(user),
        enabled: showField,
        refetchInterval,
    });
    if (!showSchedule && !showField) return null;
    const summary = field.data ? fieldSummary(field.data) : null;

    return (
        <section aria-label="Hoje">
            <Card className="flex flex-col gap-6 p-5! lg:flex-row lg:items-center lg:gap-12 lg:p-6!">
                {showSchedule && (
                    <div className="min-w-0 flex-1">
                        {schedule.isError ? <BlockError title="Programação de hoje" onRetry={() => { void schedule.refetch(); }} retrying={schedule.isFetching} />
                            : schedule.data ? <ScheduleProgress schedule={schedule.data} />
                                : <Skeleton count={3} />}
                    </div>
                )}
                {showField && (
                    <div className={showSchedule ? 'lg:w-[420px] lg:shrink-0' : 'flex-1'}>
                        {field.isError ? <BlockError title="Equipes em visita" onRetry={() => { void field.refetch(); }} retrying={field.isFetching} />
                            : !summary ? <Skeleton count={3} />
                                : (
                                    <div className="grid grid-cols-2 gap-6">
                                        <div>
                                            <p className="text-display tabular-nums text-fg">{summary.teams}</p>
                                            <p className="text-body text-fg">{summary.teams === 1 ? 'Equipe em visita' : 'Equipes em visita'}</p>
                                            {!teams.isError && !!teams.data && teams.data >= summary.teams && (
                                                <p className="text-label font-normal text-fg-muted">de {teams.data} {teams.data === 1 ? 'equipe' : 'equipes'}</p>
                                            )}
                                        </div>
                                        {summary.longest && (
                                            <button
                                                type="button"
                                                onClick={() => onOpenVisit(summary.longest!.visitId)}
                                                className="cursor-pointer rounded-xl text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                                            >
                                                <span className="block text-display tabular-nums text-fg">{summary.longest.duration}</span>
                                                <span className="block text-body text-fg">Visita mais longa</span>
                                                <span className="line-clamp-2 text-label font-normal text-fg-muted">{summary.longest.unit}</span>
                                            </button>
                                        )}
                                    </div>
                                )}
                    </div>
                )}
            </Card>
        </section>
    );
};

const ScheduleProgress: React.FC<{ schedule: CentralSchedule }> = ({ schedule }) => {
    if (schedule.total === 0) return <p className="text-body text-fg-muted">Nenhuma programação para hoje.</p>;
    const parts = [
        { n: schedule.done, label: schedule.done === 1 ? 'concluída' : 'concluídas', color: 'bg-brand' },
        { n: schedule.running, label: 'em execução', color: 'bg-fg-subtle' },
        { n: schedule.suspended, label: schedule.suspended === 1 ? 'suspensa' : 'suspensas', color: 'bg-warning' },
        { n: schedule.pending, label: schedule.pending === 1 ? 'não iniciada' : 'não iniciadas', color: 'bg-fg/15' },
    ].filter(p => p.n > 0);
    return (
        <div className="flex flex-col gap-3">
            <h2 className="text-headline text-fg">
                {schedule.total === 1
                    ? `Hoje: a OS programada ${schedule.done === 1 ? 'já foi concluída' : 'ainda não foi concluída'}`
                    : `Hoje: ${schedule.done} das ${schedule.total} OS programadas já concluídas`}
            </h2>
            <div aria-hidden="true" className="flex h-4 gap-0.5 overflow-hidden rounded-full">
                {parts.map(p => <span key={p.label} className={p.color} style={{ flex: p.n }} />)}
            </div>
            <ul className="flex flex-wrap gap-x-5 gap-y-1">
                {parts.map(p => (
                    <li key={p.label} className="flex items-center gap-2 text-label font-normal text-fg-muted">
                        <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${p.color}`} />{p.n} {p.label}
                    </li>
                ))}
            </ul>
        </div>
    );
};
