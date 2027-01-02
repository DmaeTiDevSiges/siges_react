import React, { useState } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { AlertCard, AlertCards, AlertError, AlertHeader, AlertItems, AlertLoading, AlertSections, type CentralTone } from '../../components/dashboards/central/CentralAlerts';
import { CentralToday } from '../../components/dashboards/central/CentralToday';
import { CentralMonth } from '../../components/dashboards/central/CentralMonth';
import { CentralPanels, type CentralPanel } from '../../components/dashboards/central/CentralPanels';
import { getManagementItems } from '../../components/shell/managementNav';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { Card } from '../../components/ui/Card';
import { Loading } from '../../components/ui/Loading';
import { Skeleton } from '../../components/ui/Skeleton';
import { usePermissions } from '../../contexts/PermissionsContext';
import { useLiveInvalidation } from '../../hooks/useLiveInvalidation';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { dataService } from '../../services/dataService';
import type { User } from '../../types';
import { useShiftHours } from '../../hooks/useShiftHours';
import { formatDateInBrazil, getBrazilDateInputValue } from '../../utils/formatters';
import { shortCurrency } from '../../utils/managementCentralMonth';
import {
    OVERDUE_DAYS, budgetsBlock, centralTitle, companyNameOf, materialsBlock, overdueBlock, maintenanceBlock, visitsBlock,
    type CentralBlock, type CentralItem,
} from '../../utils/managementCentral';

/**
 * Gestão > Central: o que precisa da atenção do gestor agora. Só leitura, só para admin super.
 * Regras e fases: docs/PLANO_CENTRAL_GESTAO.md.
 */

interface ManagementCentralScreenProps {
    currentUser: User | null;
    /** `tab`: aba do detalhe da OS a abrir. */
    onOpenOrder: (orderId: string, tab?: 'Orçamentos') => void;
    onOpenVisit: (visitId: string) => void;
    onOpenAsset: (assetId: string) => void;
    /** Id do item no menu de telas de Gestão (managementNav). */
    onOpenPanel: (managementId: string) => void;
}

type CentralUser = { id: string; isAdminSuper: boolean };
type Area = 'Serviços' | 'Ativos' | 'Materiais' | 'Contratos';

interface AlertDefinition {
    id: string;
    area: Area;
    /** Permissão do painel de origem: sem ela, nem consulta. */
    permission: string;
    title: string;
    icon: string;
    tone: CentralTone;
    /** Continua na lista com zero, enquanto houver outro alerta. */
    showZero?: boolean;
    /** Botão que abre o painel de origem. Sem ele, o alerta só lista os itens. */
    panel?: { id: string; label: string };
    load: (user: CentralUser) => Promise<CentralBlock>;
}

/** Na ordem de exibição: o que está parado ou atrasado vem antes do que espera decisão. */
const ALERTS: AlertDefinition[] = [
    {
        id: 'assets', area: 'Ativos', permission: 'dashboard_units_assets_tags', title: 'Ativos em manutenção', icon: 'build', tone: 'danger',
        load: () => dataService.getCentralMaintenanceAssets(getBrazilDateInputValue()).then(rows => maintenanceBlock(rows)),
    },
    {
        id: 'orders', area: 'Serviços', permission: 'dashboard_orders', title: 'OS atrasadas', icon: 'assignment_late', tone: 'danger',
        load: () => dataService.getCentralOverdueOrders(OVERDUE_DAYS).then(overdueBlock),
    },
    {
        id: 'visits', area: 'Serviços', permission: 'dashboard_orders_visits', title: 'Visitas aguardando aprovação', icon: 'fact_check', tone: 'warning',
        load: user => dataService.getCentralVisitsToApprove(user).then(rows => visitsBlock(rows)),
    },
    {
        id: 'materials', area: 'Materiais', permission: 'dashboard_materials', title: 'Materiais', icon: 'trolley', tone: 'warning',
        load: () => Promise.all([dataService.getCentralMaterialsBelowMin(), dataService.getCentralMaterialMovements(getBrazilDateInputValue())])
            .then(([belowMin, movements]) => materialsBlock({ belowMin, movements })),
    },
    {
        id: 'budgets', area: 'Contratos', permission: 'dashboard_orders_budgets', title: 'Orçamentos em análise', icon: 'request_quote', tone: 'warning', showZero: true,
        panel: { id: 'budgets', label: 'Orçamentos' }, load: user => dataService.getCentralBudgetsWaiting(user).then(rows => budgetsBlock(rows)),
    },
];

const AREAS: Area[] = ['Serviços', 'Ativos', 'Materiais', 'Contratos'];

const REFRESH_MS = 5 * 60_000;
const KEYS = [['management-central']];
/** Cartão aberto: vale até fechar o app, para voltar ao mesmo lugar depois de abrir um item. */
const SELECTED_KEY = 'management_central_selected';
/** Empresa que filtra a lista do cartão aberto. */
const COMPANY_KEY = 'management_central_company';

const readSession = (key: string): string | null => {
    try { return sessionStorage.getItem(key); } catch { return null; }
};
const writeSession = (key: string, value: string | null) => {
    try {
        if (value) sessionStorage.setItem(key, value);
        else sessionStorage.removeItem(key);
    } catch { /* sem armazenamento, a escolha só não é lembrada */ }
};

export const ManagementCentralScreen: React.FC<ManagementCentralScreenProps> = props => {
    const { canView, loading } = usePermissions();
    if (loading || !props.currentUser) return <div className="flex justify-center py-16"><Loading size="md" /></div>;
    // Por enquanto só o admin super, mesmo que o perfil tenha a permissão da rota.
    if (!props.currentUser.isAdminSuper || !canView('dashboard_central')) {
        return <p className="p-6 text-center text-label text-fg-muted">Seu perfil não tem permissão para ver a Central.</p>;
    }
    return <Central {...props} currentUser={props.currentUser} />;
};

const Central: React.FC<ManagementCentralScreenProps & { currentUser: User }> = ({ currentUser, onOpenOrder, onOpenVisit, onOpenAsset, onOpenPanel }) => {
    const { canView } = usePermissions();
    const isWide = useMediaQuery('(min-width: 1024px)');
    const [area, setArea] = useState<Area | null>(null);
    const [selectedId, setSelectedId] = useState(() => readSession(SELECTED_KEY));
    const [sectionId, setSectionId] = useState<string | null>(null);
    const [savedCompany, setSavedCompany] = useState(() => readSession(COMPANY_KEY));
    const select = (id: string | null, companyName: string | null = null) => {
        setSelectedId(id);
        writeSession(SELECTED_KEY, id);
        setSavedCompany(companyName);
        writeSession(COMPANY_KEY, companyName);
    };
    const user: CentralUser = { id: String(currentUser.id), isAdminSuper: !!currentUser.isAdminSuper };

    useLiveInvalidation({ keys: KEYS, event: 'refresh_dashboard' });
    const definitions = ALERTS.filter(a => canView(a.permission));
    const results = useQueries({
        queries: definitions.map(a => ({
            queryKey: ['management-central', a.id, user.id, user.isAdminSuper],
            queryFn: () => a.load(user),
            refetchInterval: REFRESH_MS,
        })),
    });

    // Erro numa atualização vale como erro: o número antigo não é mostrado como atual.
    const alerts = definitions.map((definition, i) => {
        const query = results[i];
        return { ...definition, query, block: query.isError ? undefined : query.data };
    });
    const totalOf = (list: typeof alerts) => list.reduce((sum, a) => sum + (a.block?.total ?? 0), 0);
    const total = totalOf(alerts);
    /** Sem total confiável (erro ou carregando), o filtro mostra um traço, nunca zero. */
    const areaCount = (name: Area) => {
        const list = alerts.filter(a => a.area === name);
        return list.some(a => a.block) ? totalOf(list) : null;
    };
    const loading = alerts.some(a => a.query.isPending);
    const failed = alerts.some(a => a.query.isError);
    const areas = AREAS.filter(name => definitions.some(a => a.area === name));

    const inArea = alerts.filter(a => !area || a.area === area);
    const isPendingOrOpen = (a: (typeof alerts)[number]) => !a.block || a.block.total > 0;
    // Tudo zerado: o cartão "Operação em dia" vale mais que uma linha com zero.
    const shown = inArea.some(isPendingOrOpen) ? inArea.filter(a => isPendingOrOpen(a) || a.showZero) : [];
    const withItems = shown.flatMap(a => (a.block ? [{ ...a, block: a.block }] : []));
    const chosen = withItems.find(a => a.id === selectedId);
    /** No computador sempre há um alerta aberto abaixo; no celular, só o tocado. */
    const open = chosen ?? (isWide ? withItems[0] : undefined);
    const notes = alerts.flatMap(a => ((!area || a.area === area) && a.block?.note ? [a.block.note] : []));

    const updatedAt = Math.max(0, ...results.map(r => r.dataUpdatedAt));
    const day = formatDateInBrazil(new Date(), 'date', undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    const today = getBrazilDateInputValue();
    const metrics = useCentralMetrics(currentUser, user, today);
    const panels: CentralPanel[] = getManagementItems(canView, user.isAdminSuper)
        .filter(i => i.id !== 'central' && i.id !== 'marketing') // Divulgações não tem número para mostrar
        .map(i => ({ id: i.id, label: i.label, ...blockPanel(i.id) }));
    /** Painéis cujo número é o próprio total do alerta. */
    function blockPanel(id: string): Pick<CentralPanel, 'value' | 'hint'> {
        const alert = id === 'materials' || id === 'budgets' ? alerts.find(a => a.id === id) : undefined;
        if (!alert) return metrics.panels[id] ?? { value: null, hint: '' };
        return { value: alert.query.isError ? null : alert.block && String(alert.block.total), hint: id === 'materials' ? 'em compras, no mínimo ou abaixo' : 'em análise' };
    }

    const openItem = (item: CentralItem) => {
        if (item.visitId) onOpenVisit(item.visitId);
        else if (item.assetId) onOpenAsset(item.assetId);
        else if (item.orderId) onOpenOrder(item.orderId, open?.id === 'budgets' ? 'Orçamentos' : undefined);
    };
    const panel = open?.panel;
    // Empresa sem mais nenhum item (a lista atualizou): o filtro deixa de valer.
    const company = open?.block.items.some(i => companyNameOf(i) === savedCompany) ? savedCompany : null;
    const section = open?.block.sections && (open.block.sections.find(s => s.id === sectionId) ?? open.block.sections[0]);
    const openBlock = open && (section ? { ...open.block, items: section.items } : company ? { ...open.block, items: open.block.items.filter(i => companyNameOf(i) === company) } : open.block);
    const header = open && (
        <AlertHeader title={open.title} items={open.block.items} company={company} onSelectCompany={name => select(open.id, name)} />
    );
    const sections = open?.block.sections && section && (
        <AlertSections title={open.title} sections={open.block.sections} selectedId={section.id} onSelect={setSectionId} />
    );
    const items = open && openBlock && (
        // A chave volta a lista ao começo ao trocar de alerta ou de empresa.
        <AlertItems key={`${open.id}:${section?.id ?? company ?? ''}`} block={openBlock} tone={section?.tone ?? open.tone} emptyText={section?.empty} panelLabel={panel?.label} onOpenItem={openItem} onOpenPanel={() => { if (panel) onOpenPanel(panel.id); }} />
    );

    return (
        <div className="flex min-h-full w-full flex-col gap-5 p-4 pb-32 lg:px-6 lg:pb-0">
            {definitions.length > 0 && (
                <>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h2 aria-live="polite" className="text-title text-fg lg:text-display">{centralTitle({ total, loading, failed })}</h2>
                            <p className="text-label font-normal text-fg-muted">
                                <span className="inline-block first-letter:uppercase">{day}</span>
                                {updatedAt > 0 && ` · atualizado às ${formatDateInBrazil(new Date(updatedAt), 'time', undefined, { hour: '2-digit', minute: '2-digit' })}`}
                            </p>
                        </div>
                        {areas.length > 1 && total > 0 && (
                            <div role="group" aria-label="Filtrar alertas por área" className="no-scrollbar -mx-4 flex max-w-[calc(100%+2rem)] gap-2 overflow-x-auto px-4 py-1">
                                <AreaPill label="Tudo" count={total} isSelected={!area} onClick={() => setArea(null)} />
                                {areas.map(name => (
                                    <AreaPill key={name} label={name} count={areaCount(name)} isSelected={area === name} onClick={() => setArea(name)} />
                                ))}
                            </div>
                        )}
                    </div>

                    {shown.length > 0 ? (
                        <section aria-label="Precisa de você" className="flex flex-col gap-4 lg:min-h-[540px] lg:flex-1">
                            <AlertCards>
                                {shown.map(a => a.query.isError
                                    ? <AlertError key={a.id} title={a.title} onRetry={() => { void a.query.refetch(); }} retrying={a.query.isFetching} />
                                    : a.block
                                        ? <AlertCard key={a.id} title={a.title} icon={a.icon} tone={a.tone} block={a.block} selected={open?.id === a.id} onSelect={() => select(a.id)} />
                                        : <AlertLoading key={a.id} title={a.title} />)}
                            </AlertCards>
                            {isWide && (
                                // Altura fixa pelo espaço da tela: muitos itens rolam aqui dentro, sem esticar a página.
                                <Card className="relative flex-1">
                                    <div className="absolute inset-0 flex flex-col gap-3 p-6">
                                        {open ? <>{header}{sections}{items}</>
                                            : loading ? <Skeleton count={6} />
                                                : <p className="text-body text-fg-muted">Os itens aparecem aqui quando os alertas carregarem.</p>}
                                    </div>
                                </Card>
                            )}
                        </section>
                    ) : (
                        <Card className="flex items-center gap-4 p-5!">
                            <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-success-soft text-success-strong">
                                <span className="material-symbols-outlined text-[24px]">check</span>
                            </span>
                            <div>
                                <h3 className="text-headline text-fg">{area ? `${area}: nada pendente` : 'Operação em dia'}</h3>
                                <p className="text-label font-normal text-fg-muted">Novos atrasos, paradas e aprovações aparecem aqui.</p>
                            </div>
                        </Card>
                    )}
                    {notes.map(note => <p key={note} className="text-label font-normal text-fg-muted">{note}</p>)}
                </>
            )}

            <CentralToday
                user={user}
                showSchedule={canView('orders_daily_schedule')}
                showField={canView('dashboard_orders_visits')}
                refetchInterval={REFRESH_MS}
                onOpenVisit={onOpenVisit}
            />

            <CentralMonth today={today} orders={metrics.orders} availability={metrics.availability} visits={metrics.visits} />

            <CentralPanels panels={panels} onOpen={onOpenPanel} />

            {definitions.length === 0 && !canView('orders_daily_schedule') && (
                <p className="p-6 text-center text-label text-fg-muted">Seu perfil ainda não tem acesso aos painéis que alimentam a Central.</p>
            )}

            {!isWide && (
                <BottomSheet
                    isOpen={!!open}
                    onClose={() => select(null)}
                    height="auto"
                    compact
                    ariaLabel={open?.title}
                    title={header}
                >
                    <div className="flex flex-col gap-4 bg-bg px-5 pb-6">{sections}{items}</div>
                </BottomSheet>
            )}
        </div>
    );
};

const AreaPill: React.FC<{ label: string; count: number | null; isSelected: boolean; onClick: () => void }> = ({ label, count, isSelected, onClick }) => (
    <button
        type="button"
        onClick={onClick}
        aria-pressed={isSelected}
        aria-label={`${label}: ${count ?? 'não carregou'}`}
        className={`flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 text-label transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${isSelected ? 'bg-brand text-on-brand' : 'bg-surface text-fg hover:bg-brand-soft'}`}
    >
        {label}<b className="font-bold tabular-nums">{count ?? '—'}</b>
    </button>
);

/** Números do mês e de cada painel. Cada consulta só roda com a permissão do painel. */
const useCentralMetrics = (currentUser: User, user: CentralUser, today: string) => {
    const { canView } = usePermissions();
    const { normalShiftHours, extraShiftHours } = useShiftHours();
    const hours = (value: string) => Number(value.replace(',', '.')) || 0;
    const allowed = new Set(getManagementItems(canView, user.isAdminSuper).map(i => i.id));
    const options = { refetchInterval: REFRESH_MS };
    const key = (name: string) => ['management-central', name, user.id, user.isAdminSuper, today];
    const { companyId, departmentId } = currentUser;

    const orders = useQuery({ ...options, queryKey: key('orders-month'), queryFn: () => dataService.getCentralOrdersMonth(), enabled: allowed.has('orders') });
    const availability = useQuery({ ...options, queryKey: key('availability-month'), queryFn: () => dataService.getCentralAvailabilityMonth(), enabled: allowed.has('units') });
    const visits = useQuery({ ...options, queryKey: key('visits-month'), queryFn: () => dataService.getCentralVisitsMonth(user, today), enabled: allowed.has('visits') });
    const inProgress = useQuery({ ...options, queryKey: ['management-central', 'field', user.id], queryFn: () => dataService.getCentralVisitsInProgress(user), enabled: allowed.has('visits') });
    const schedule = useQuery({ ...options, queryKey: ['management-central', 'schedule', user.id, today], queryFn: () => dataService.getCentralSchedule(today), enabled: allowed.has('schedule') });
    const requests = useQuery({ ...options, queryKey: key('requests'), queryFn: () => dataService.getCentralRequestsWaiting(), enabled: allowed.has('requests') });
    const authorized = useQuery({ ...options, queryKey: key('authorized'), queryFn: () => dataService.getCentralAuthorizedOrders(), enabled: allowed.has('timeline') });
    const transport = useQuery({ ...options, queryKey: key('transport'), queryFn: () => dataService.getCentralTransportExpenses(today), enabled: allowed.has('transport') });
    const contracts = useQuery({ ...options, queryKey: key('contracts'), queryFn: () => dataService.getCentralContractsExpiring(today), enabled: allowed.has('contracts') });
    const evaluations = useQuery({ ...options, queryKey: key('evaluations'), queryFn: () => dataService.getCentralEvaluationsPending(user), enabled: allowed.has('evaluations') });
    const idleness = useQuery({
        ...options,
        queryKey: [...key('idleness'), companyId, departmentId, normalShiftHours, extraShiftHours],
        queryFn: () => dataService.getCentralIdleness({ companyId, departmentId, today, normalHours: hours(normalShiftHours), extraHours: hours(extraShiftHours) }),
        enabled: allowed.has('idleness'),
    });

    /** `undefined` carregando, `null` com erro. */
    function show<T>(query: { data: T | undefined; isError: boolean }, text: (data: T) => string): string | null | undefined {
        return query.isError ? null : query.data === undefined ? undefined : text(query.data);
    }
    const count = (n: number) => n.toLocaleString('pt-BR');
    const percent = (n: number | null) => (n === null ? '—' : `${n.toLocaleString('pt-BR')}%`);
    const panels: Record<string, Pick<CentralPanel, 'value' | 'hint'>> = {
        orders: { value: show(orders, d => count(d.open)), hint: 'em aberto' },
        requests: { value: show(requests, count), hint: 'sem OS gerada' },
        schedule: { value: show(schedule, d => count(d.total)), hint: 'OS para hoje' },
        visits: { value: show(inProgress, d => count(d.length)), hint: 'em andamento' },
        timeline: { value: show(authorized, count), hint: 'OS autorizadas' },
        calendar: { value: show(visits, d => count(d.visits)), hint: 'visitas no mês' },
        units: { value: show(availability, d => percent(d.current)), hint: 'no mês' },
        transport: { value: show(transport, shortCurrency), hint: 'de despesas no mês' },
        contracts: { value: show(contracts, count), hint: contracts.data === 1 ? 'vence em 30 dias' : 'vencem em 30 dias' },
        evaluations: { value: show(evaluations, count), hint: 'a preencher' },
        idleness: { value: show(idleness, percent), hint: idleness.data === null ? 'sem turnos lançados' : 'das horas do mês' },
    };
    return {
        panels,
        orders: allowed.has('orders') ? orders : undefined,
        availability: allowed.has('units') ? availability : undefined,
        visits: allowed.has('visits') ? visits : undefined,
    };
};
