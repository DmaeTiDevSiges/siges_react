import React from 'react';
import type { Company, OrderVisit, User } from '../../types';
import type { VisitMapTarget } from '../../utils/visitMapTarget';
import { visitPresence } from '../../utils/visitPresence';
import { formatDistance } from '../../utils/geo';
import { formatDateInBrazil, formatDurationHuman, getInitials, parseBrazilDate } from '../../utils/formatters';
import { getLeaderStatus, LEADER_STATUS_COLORS, LEADER_STATUS_LABELS } from '../../utils/leaderStatus';
import { OptimizedImage } from '../ui/OptimizedImage';
import { CompanyAvatar } from '../ui/CompanyAvatar';
import { IconButton } from '../ui/IconButton';

export type VisitStatusFilter = 'all' | 'open' | 'closed';

interface VisitsMapPanelProps {
    company: Company;
    leaders: User[];
    users: User[];
    /** Visitas já filtradas e ordenadas. */
    visits: OrderVisit[];
    counts: Record<VisitStatusFilter, number>;
    filter: VisitStatusFilter;
    onFilterChange: (filter: VisitStatusFilter) => void;
    targets: Record<string, VisitMapTarget>;
    routeDistances: Record<string, number>;
    /** Cor da rota de cada visita selecionada (id da visita). */
    visitColors: Record<string, string>;
    /** Cor da rota do líder com visita selecionada (id do líder). */
    leaderColors: Record<string, string>;
    /** Líderes marcados (visíveis no mapa). */
    shownLeaderIds: Set<string>;
    onLeaderClick: (leader: User) => void;
    onVisitClick: (visitId: string) => void;
    collapsed: boolean;
    onToggleCollapsed: () => void;
    /** Computador: painel lateral. Celular: líderes em cima e visitas em faixa embaixo. */
    isDesktop: boolean;
    /** Só no app Android. */
    onBack?: () => void;
}

const FILTERS: { value: VisitStatusFilter; label: string }[] = [
    { value: 'all', label: 'Todas' },
    { value: 'open', label: 'Abertas' },
    { value: 'closed', label: 'Encerradas' },
];

const hoursBetween = (start: string, end: string | number): number =>
    (parseBrazilDate(end).getTime() - parseBrazilDate(start).getTime()) / 3_600_000;

const clock = (value: string) => formatDateInBrazil(value, 'time', [], { hour: '2-digit', minute: '2-digit' });

const visitTime = (visit: OrderVisit): string => {
    if (!visit.ovStartedAt) return '';
    if (!visit.ovEndedAt) return `há ${formatDurationHuman(Math.max(0, hoursBetween(visit.ovStartedAt, Date.now())))}`;
    const duration = formatDurationHuman(hoursBetween(visit.ovStartedAt, visit.ovEndedAt));
    return `${clock(visit.ovStartedAt)} → ${clock(visit.ovEndedAt)}${duration ? ` (${duration})` : ''}`;
};

const positionAge = (heartbeat?: string): string => {
    const minutes = heartbeat ? (Date.now() - new Date(heartbeat).getTime()) / 60_000 : NaN;
    if (Number.isNaN(minutes)) return '–';
    if (minutes < 1) return 'agora';
    return minutes < 60 ? `${Math.floor(minutes)} min` : `${Math.floor(minutes / 60)} h`;
};

/** "7,5 km" */
const distanceLabel = (meters: number) => formatDistance(meters).replace('.', ',').replace(/k?m$/, ' $&');

const LeaderFace: React.FC<{ leader?: User; name: string; className: string }> = ({ leader, name, className }) => (
    <span className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-2 text-xs font-semibold text-fg ${className}`}>
        {leader?.avatarUrl && !leader.avatarUrl.includes('noImageUser.png')
            ? <OptimizedImage src={leader.avatarUrl} alt="" preset="thumbnail" className="h-full w-full object-cover" useSrcSet={false} />
            : getInitials(name)}
    </span>
);

const PresenceLine: React.FC<{ leader?: User; target?: VisitMapTarget; routeMeters?: number }> = ({ leader, target, routeMeters }) => {
    const presence = visitPresence(leader, target);
    const [icon, tone, text] = ((): [string, string, string] => {
        switch (presence.state) {
            case 'on-site': return ['check_circle', 'rounded-full bg-success-soft px-2 py-0.5 text-fg', 'No local'];
            case 'away': return ['warning', 'rounded-full bg-warning-soft px-2 py-0.5 text-fg', `A ${distanceLabel(routeMeters || presence.meters)} do local`];
            case 'uncertain': return ['location_searching', 'text-fg-muted', 'Posição imprecisa do líder'];
            case 'stale': return ['schedule', 'text-fg-muted', Number.isFinite(presence.minutes)
                ? `Última posição há ${positionAge(leader?.trackerHeartbeatAt)}`
                : 'Posição do líder sem horário'];
            case 'no-target': return ['location_off', 'text-fg-muted', 'Local sem coordenadas'];
            default: return ['location_off', 'text-fg-muted', 'Líder sem localização'];
        }
    })();
    return (
        <span className={`flex items-center gap-1 text-xs font-semibold ${tone}`}>
            <span aria-hidden="true" className="material-symbols-outlined text-[16px]">{icon}</span>
            {text}
        </span>
    );
};

/** Líderes e visitas sobre o mapa (estilo Novo). */
export const VisitsMapPanel: React.FC<VisitsMapPanelProps> = ({
    company, leaders, users, visits, counts, filter, onFilterChange, targets, routeDistances, visitColors,
    leaderColors, shownLeaderIds, onLeaderClick, onVisitClick, collapsed, onToggleCollapsed, isDesktop, onBack,
}) => {
    const box = 'pointer-events-auto rounded-2xl bg-surface text-fg shadow-lg ring-1 ring-line';

    const toggle = (
        <IconButton
            icon={collapsed === isDesktop ? 'expand_more' : 'expand_less'}
            ariaLabel={collapsed ? 'Mostrar visitas' : 'Recolher visitas'}
            aria-expanded={!collapsed}
            onClick={onToggleCollapsed}
        />
    );

    const header = (
        <div className="shrink-0 px-4 pt-3">
            <div className="flex items-center gap-2">
                {onBack && <IconButton icon="arrow_back" ariaLabel="Voltar" onClick={onBack} />}
                <h1 className="min-w-0 flex-1 truncate text-base font-bold">Visitas em tempo real</h1>
                <CompanyAvatar src={company.logoUrl} name={company.name} size="sm" className="h-9! w-9!" />
                {isDesktop && toggle}
            </div>
            {/* No computador quebra linha: em uma só, os líderes além do quinto ficavam escondidos. */}
            <div className={`-mx-1 flex gap-1 py-2 ${isDesktop ? 'max-h-60 flex-wrap overflow-y-auto' : 'no-scrollbar overflow-x-auto'}`}>
                {leaders.length === 0 && <p className="px-1 text-xs text-fg-muted">Nenhum líder encontrado</p>}
                {leaders.map(leader => {
                    const name = leader.nameShort || leader.nameFull || 'Líder';
                    const status = getLeaderStatus(leader);
                    const ring = status === 'busy'
                        ? (leaderColors[leader.id] || 'var(--color-brand)')
                        : LEADER_STATUS_COLORS[status];
                    const shown = shownLeaderIds.has(String(leader.id));
                    return (
                        <button
                            key={leader.id}
                            type="button"
                            title={`${name} — ${LEADER_STATUS_LABELS[status]}`}
                            aria-pressed={shown}
                            onClick={() => onLeaderClick(leader)}
                            className={`flex w-16 shrink-0 cursor-pointer flex-col items-center rounded-xl py-1 ${shown ? 'bg-surface-2' : 'opacity-50 grayscale'}`}
                        >
                            <span className="rounded-full p-[3px]" style={{ background: ring }}>
                                <LeaderFace leader={leader} name={name} className="h-9 w-9" />
                            </span>
                            <span className="mt-1 max-w-full truncate px-0.5 text-xs font-semibold">{name.split(' ')[0]}</span>
                            <span className="text-xs text-fg-muted">{positionAge(leader.trackerHeartbeatAt)}</span>
                        </button>
                    );
                })}
            </div>
        </div>
    );

    const filters = (
        <div className="flex shrink-0 items-center gap-1 px-3">
            <div role="group" aria-label="Filtrar visitas" className="no-scrollbar flex min-w-0 flex-1 gap-1 overflow-x-auto">
                {FILTERS.map(({ value, label }) => (
                    <button
                        key={value}
                        type="button"
                        aria-pressed={filter === value}
                        onClick={() => onFilterChange(value)}
                        className="flex h-11 shrink-0 cursor-pointer items-center"
                    >
                        <span className={`flex h-9 items-center gap-1 rounded-full px-3 text-xs font-semibold ${filter === value ? 'bg-brand-soft text-brand' : 'bg-surface-2 text-fg'}`}>
                            {label} <span className="tabular-nums">{counts[value]}</span>
                        </span>
                    </button>
                ))}
            </div>
            {!isDesktop && toggle}
        </div>
    );

    const cards = (
        <ul className={isDesktop
            ? 'flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3 pt-1'
            : 'no-scrollbar flex gap-2 overflow-x-auto px-3 pb-3'}>
            {visits.length === 0 && <li className="w-full py-4 text-center text-sm text-fg-muted">Nenhuma visita encontrada</li>}
            {visits.map(visit => {
                const closed = !!visit.ovEndedAt;
                const color = visitColors[visit.id];
                const leader = users.find(u => String(u.id) === String(visit.ovTeamLeadId));
                const leaderName = visit.teamLeaderName || leader?.nameShort || 'Sem líder';
                const services = visit.requestedServices || '';
                // A descrição do serviço costuma já trazer "SETOR > POSIÇÃO": não repete.
                const place = visit.assetTagSubDescription || visit.assetTagDescription;
                const showPlace = place && !services.toLowerCase().includes(place.toLowerCase());
                return (
                    <li key={visit.id} className={isDesktop ? '' : 'w-[17rem] shrink-0'}>
                        <button
                            type="button"
                            disabled={closed}
                            aria-pressed={closed ? undefined : !!color}
                            onClick={() => onVisitClick(visit.id)}
                            className={`flex h-full w-full flex-col gap-1.5 rounded-xl border-l-4 p-3 text-left ${closed ? 'cursor-default bg-surface-2/60' : 'cursor-pointer bg-surface-2'}`}
                            style={{ borderLeftColor: color || (closed ? 'transparent' : 'var(--color-line)') }}
                        >
                            <span className="flex w-full items-center gap-2">
                                <LeaderFace leader={leader} name={leaderName} className="h-7 w-7 bg-surface! text-[11px]!" />
                                <span className="min-w-0 flex-1 truncate text-sm font-bold">{leaderName}</span>
                                <span className="shrink-0 text-xs tabular-nums text-fg-muted">{visit.ovMask || `#${visit.id}`}</span>
                            </span>
                            <span className="w-full truncate text-xs font-semibold">
                                {visit.unitDescription || 'Unidade não informada'}{showPlace ? ` · ${place}` : ''}
                            </span>
                            {services && <span className="line-clamp-2 text-xs text-fg-muted">{services}</span>}
                            <span className="mt-auto flex w-full flex-wrap items-center justify-between gap-x-2">
                                {closed
                                    ? <span className="text-xs font-semibold text-fg-muted">Encerrada</span>
                                    : <PresenceLine leader={leader} target={targets[visit.id]} routeMeters={routeDistances[visit.id]} />}
                                <span className="text-xs tabular-nums text-fg-muted">{visitTime(visit)}</span>
                            </span>
                        </button>
                    </li>
                );
            })}
        </ul>
    );

    if (isDesktop) {
        return (
            <aside aria-label="Líderes e visitas" className={`${box} absolute left-4 top-4 z-20 flex max-h-[calc(100%-2rem)] w-[22.5rem] flex-col`}>
                {header}
                {!collapsed && <>{filters}{cards}</>}
            </aside>
        );
    }

    return (
        <>
            <div className={`${box} absolute left-3 top-3 z-20 max-w-[calc(100%-4.5rem)]`}>{header}</div>
            <div className={`${box} absolute inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-10`}>
                {filters}
                {!collapsed && cards}
            </div>
        </>
    );
};
