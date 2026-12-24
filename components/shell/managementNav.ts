/**
 * Telas de Gestão do visual novo: uma única lista alimenta os atalhos redondos e a folha "Mais".
 * Permissões e destinos são os mesmos das abas atuais (`DashboardTabs`) — ver o teste de paridade.
 */

export type ManagementGroup = 'service' | 'resources' | 'contracts';
export type OrdersTab = 'OS' | 'VISITAS';

export interface ManagementTarget {
    screen: string;
    activeTab?: string;
    ordersTab?: OrdersTab;
}

export interface ManagementItem {
    id: string;
    label: string;
    icon: string;
    group: ManagementGroup;
    target: ManagementTarget;
}

type CanView = (key: string) => boolean;
interface ManagementEntry extends ManagementItem {
    isAllowed: (canView: CanView, isAdminSuper: boolean) => boolean;
}

export const MANAGEMENT_GROUP_LABELS: Record<ManagementGroup, string> = {
    service: 'Atendimento',
    resources: 'Recursos',
    contracts: 'Contratos',
};

const needs = (key: string) => (canView: CanView) => canView(key);
/** Telas que também são a aba principal ativa. */
const ownTab = (screen: string): ManagementTarget => ({ screen, activeTab: screen });

/** Na ordem de exibição. */
const ENTRIES: ManagementEntry[] = [
    { id: 'orders', label: "OS's", icon: 'assignment', group: 'service', target: { screen: 'orders-dashboard', ordersTab: 'OS' }, isAllowed: needs('dashboard_orders') },
    { id: 'visits', label: 'Visitas', icon: 'engineering', group: 'service', target: { screen: 'visits-dashboard', ordersTab: 'VISITAS' }, isAllowed: needs('dashboard_orders_visits') },
    { id: 'schedule', label: 'Programação', icon: 'event_note', group: 'service', target: ownTab('orders-daily-schedule'), isAllowed: needs('orders_daily_schedule') },
    { id: 'budgets', label: 'Orçamentos', icon: 'request_quote', group: 'contracts', target: ownTab('budgets-dashboard'), isAllowed: needs('dashboard_orders_budgets') },
    { id: 'requests', label: "SS's", icon: 'support_agent', group: 'service', target: { screen: 'ss-dashboard' }, isAllowed: needs('dashboard_services') },
    { id: 'timeline', label: 'Cronograma', icon: 'view_timeline', group: 'service', target: ownTab('grant-dashboard'), isAllowed: needs('orders_timeline') },
    { id: 'calendar', label: 'Calendário', icon: 'calendar_view_week', group: 'service', target: { screen: 'dashboard-orders-admin-calendar' }, isAllowed: (canView, isAdminSuper) => isAdminSuper && canView('dashboard_orders_visits') },
    { id: 'units', label: 'Unidades', icon: 'apartment', group: 'resources', target: ownTab('dashboard-units-assets-tags'), isAllowed: needs('dashboard_units_assets_tags') },
    { id: 'materials', label: 'Materiais', icon: 'trolley', group: 'resources', target: { screen: 'materials-dashboard' }, isAllowed: needs('dashboard_materials') },
    { id: 'transport', label: 'Transportes', icon: 'local_shipping', group: 'resources', target: ownTab('rental-apportionment'), isAllowed: needs('dashboard_vehicles') },
    { id: 'idleness', label: 'Ociosidade', icon: 'hourglass_empty', group: 'resources', target: ownTab('team-shifts'), isAllowed: needs('dashboard_teams_shifts') },
    { id: 'contracts', label: 'Contratos', icon: 'contract', group: 'contracts', target: ownTab('contracts-dashboard'), isAllowed: (canView, isAdminSuper) => isAdminSuper || canView('dashboard_contracts_evaluations') },
    { id: 'evaluations', label: 'Avaliações', icon: 'grading', group: 'contracts', target: ownTab('dashboard-contracts-evaluations'), isAllowed: needs('dashboard_contracts_evaluations') },
];

/** Tela → atalho ativo. `null` = é Gestão, mas não tem atalho próprio. `orders-dashboard` depende da aba. */
const ACTIVE_BY_SCREEN: Record<string, string | null> = {
    'orders-dashboard': 'orders',
    'orders-dashboard-period': 'orders',
    'visits-dashboard': 'visits',
    'orders-daily-schedule': 'schedule',
    'budgets-dashboard': 'budgets',
    'ss-dashboard': 'requests',
    'ss-dashboard-period': 'requests',
    'grant-dashboard': 'timeline',
    'dashboard-orders-admin-calendar': 'calendar',
    'dashboard-units-assets-tags': 'units',
    'materials-dashboard': 'materials',
    'rental-apportionment': 'transport',
    'rental-contracts': 'transport',
    'rate-contracts': 'transport',
    'vehicles': 'transport',
    'team-shifts': 'idleness',
    'contracts-dashboard': 'contracts',
    'dashboard-contracts-evaluations': 'evaluations',
    'dashboard-units-power-electric': null,
    'services-history': null,
};

export const isManagementScreen = (screen: string): boolean => screen in ACTIVE_BY_SCREEN;

export const getManagementItems = (canView: CanView, isAdminSuper: boolean): ManagementItem[] =>
    ENTRIES.filter(e => e.isAllowed(canView, isAdminSuper)).map(({ isAllowed: _, ...item }) => item);

export const getActiveManagementId = (screen: string, ordersTab: OrdersTab): string | null => {
    if (screen === 'orders-dashboard' && ordersTab === 'VISITAS') return 'visits';
    return ACTIVE_BY_SCREEN[screen] ?? null;
};

/** Divide entre os atalhos visíveis e o "Mais" (que ocupa um lugar). A tela atual nunca fica escondida. */
export const splitShortcuts = (
    items: ManagementItem[], slots: number, activeId: string | null,
): { visible: ManagementItem[]; hasMore: boolean } => {
    if (items.length <= slots) return { visible: items, hasMore: false };
    const visible = items.slice(0, slots - 1);
    const active = items.find(i => i.id === activeId);
    if (active && !visible.includes(active)) visible[visible.length - 1] = active;
    return { visible, hasMore: true };
};
