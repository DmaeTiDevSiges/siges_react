import React from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import {
    availabilityMetric, costMetric, doneMetric, leadMetric, monthName, monthPeriods, queueTitle, weekLabel,
    type CentralAvailabilityMonth, type CentralOrdersMonth, type CentralVisitsMonth, type DeltaTone, type MonthMetric,
} from '../../../utils/managementCentralMonth';
import { Card } from '../../ui/Card';
import { Skeleton } from '../../ui/Skeleton';
import { BlockError } from './CentralAlerts';

const TONES: Record<DeltaTone, string> = {
    danger: 'text-danger-strong', success: 'text-success-strong', warning: 'text-warning-strong', neutral: 'text-fg-muted',
};
const CHART_HEIGHT = 130;

interface CentralMonthProps {
    /** "2026-12-31" */
    today: string;
    /** `undefined` = sem permissão para o painel de origem. */
    orders?: UseQueryResult<CentralOrdersMonth>;
    availability?: UseQueryResult<CentralAvailabilityMonth>;
    visits?: UseQueryResult<CentralVisitsMonth>;
}

/** Blocos do mês (comparado ao mesmo período do anterior) e das 6 últimas semanas. */
export const CentralMonth: React.FC<CentralMonthProps> = ({ today, orders, availability, visits }) => {
    if (!orders && !availability && !visits) return null;
    const previous = monthName(monthPeriods(today).previousStart);
    return (
        <div className={`grid gap-5 ${orders ? 'lg:grid-cols-2' : ''}`}>
            <section aria-label="Números do mês">
                <Card className="h-full p-5! lg:p-6!">
                    <h2 className="text-headline text-fg first-letter:uppercase">{monthName(today)}</h2>
                    <p className="text-label font-normal text-fg-muted">Comparado ao mesmo período de {previous}</p>
                    <div className="mt-5 grid grid-cols-2 gap-x-5 gap-y-6">
                        {availability && <Metric title="Disponibilidade dos ativos" query={availability} read={data => availabilityMetric(data, previous)} />}
                        {orders && <Metric title="OS concluídas" query={orders} read={data => doneMetric(data, previous)} />}
                        {orders && <Metric title="Prazo médio da OS" query={orders} read={data => leadMetric(data, previous)} />}
                        {visits && <Metric title="Custo das visitas" query={visits} read={data => costMetric(data, previous)} />}
                    </div>
                </Card>
            </section>
            {orders && (
                <section aria-label="OS abertas e concluídas por semana">
                    <Card className="flex h-full flex-col p-5! lg:p-6!">
                        {orders.isError ? <BlockError title="OS por semana" onRetry={() => { void orders.refetch(); }} retrying={orders.isFetching} />
                            : orders.data ? <Weeks data={orders.data} />
                                : <Skeleton count={6} />}
                    </Card>
                </section>
            )}
        </div>
    );
};

function Metric<T>({ title, query, read }: { title: string; query: UseQueryResult<T>; read: (data: T) => MonthMetric }) {
    const metric = query.data !== undefined && !query.isError ? read(query.data) : null;
    return (
        <div className="min-w-0">
            <p className="text-label font-normal text-fg-muted">{title}</p>
            {metric ? (
                <>
                    <p className="whitespace-nowrap text-title tabular-nums text-fg sm:text-display">{metric.value}</p>
                    <p className={`text-label ${TONES[metric.tone]}`}>{metric.delta}</p>
                </>
            ) : query.isError ? (
                <button
                    type="button"
                    onClick={() => { void query.refetch(); }}
                    aria-label={`Tentar de novo: ${title}`}
                    className="min-h-11 cursor-pointer rounded-lg text-left text-label text-brand-strong focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                >
                    Não carregou. Tentar de novo
                </button>
            ) : <Skeleton count={2} />}
        </div>
    );
}

const Weeks: React.FC<{ data: CentralOrdersMonth }> = ({ data: { weeks } }) => {
    const max = Math.max(1, ...weeks.flatMap(w => [w.opened, w.done]));
    const bar = (value: number, color: string) => (
        <span className="flex min-w-0 max-w-7 flex-1 flex-col items-center">
            {value}
            <span className={`block w-full rounded-t-[5px] ${color}`} style={{ height: Math.round((value / max) * CHART_HEIGHT) }} />
        </span>
    );
    return (
        <>
            <h2 className="text-headline text-fg">{queueTitle(weeks)}</h2>
            <ul className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-label font-normal text-fg-muted">
                <li className="flex items-center gap-2"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-fg-subtle" />Abertas</li>
                <li className="flex items-center gap-2"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-brand" />Concluídas</li>
            </ul>
            <ul className="mt-auto grid grid-cols-6 items-end gap-1.5 pt-5 text-center text-caption tabular-nums text-fg-muted">
                {weeks.map(week => (
                    <li key={week.start}>
                        <span className="sr-only">Semana de {weekLabel(week.start)}: {week.opened} abertas e {week.done} concluídas</span>
                        <span aria-hidden="true" className="mb-1.5 flex items-end justify-center gap-[3px]">
                            {bar(week.opened, 'bg-fg-subtle')}{bar(week.done, 'bg-brand')}
                        </span>
                        <span aria-hidden="true">{weekLabel(week.start)}</span>
                    </li>
                ))}
            </ul>
        </>
    );
};
