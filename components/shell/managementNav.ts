/**
 * Telas de Gestão do visual novo: uma única lista alimenta o menu de telas do título.
 * Permissões e destinos são os mesmos das abas atuais (`DashboardTabs`) — ver o teste de paridade.
 * Só o nome de "Disponibilidade" difere: nas abas atuais a tela ainda se chama "Unidades".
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
    { id: 'central', label: 'Central', icon: 'space_dashboard', group: 'service', target: ownTab('management-central'), isAllowed: (canView, isAdminSuper) => isAdminSuper && canView('dashboard_central') },
    { id: 'orders', label: "OS's", icon: 'assignment', group: 'service', target: { screen: 'orders-dashboard', ordersTab: 'OS' }, isAllowed: needs('dashboard_orders') },
    { id: 'requests', label: "SS's", icon: 'support_agent', group: 'service', target: { screen: 'ss-dashboard' }, isAllowed: needs('dashboard_services') },
    { id: 'schedule', label: 'Programação', icon: 'event_note', group: 'service', target: ownTab('orders-daily-schedule'), isAllowed: needs('orders_daily_schedule') },
    { id: 'visits', label: 'Visitas', icon: 'engineering', group: 'service', target: { screen: 'visits-dashboard', ordersTab: 'VISITAS' }, isAllowed: needs('dashboard_orders_visits') },
    { id: 'timeline', label: 'Cronograma', icon: 'view_timeline', group: 'service', target: ownTab('grant-dashboard'), isAllowed: needs('orders_timeline') },
    { id: 'calendar', label: 'Calendário', icon: 'calendar_view_week', group: 'service', target: { screen: 'dashboard-orders-admin-calendar' }, isAllowed: (canView, isAdminSuper) => isAdminSuper && canView('dashboard_orders_visits') },
    { id: 'marketing', label: 'Divulgações', icon: 'campaign', group: 'service', target: ownTab('marketing-posts'), isAllowed: (_canView, isAdminSuper) => isAdminSuper },
    { id: 'units', label: 'Disponibilidade', icon: 'apartment', group: 'resources', target: ownTab('dashboard-units-assets-tags'), isAllowed: needs('dashboard_units_assets_tags') },
    { id: 'materials', label: 'Materiais', icon: 'trolley', group: 'resources', target: { screen: 'materials-dashboard' }, isAllowed: needs('dashboard_materials') },
    { id: 'transport', label: 'Transportes', icon: 'local_shipping', group: 'resources', target: ownTab('rental-apportionment'), isAllowed: needs('dashboard_vehicles') },
    { id: 'contracts', label: 'Contratos', icon: 'contract', group: 'contracts', target: ownTab('contracts-dashboard'), isAllowed: (canView, isAdminSuper) => isAdminSuper || canView('dashboard_contracts_evaluations') },
    { id: 'budgets', label: 'Orçamentos', icon: 'request_quote', group: 'contracts', target: ownTab('budgets-dashboard'), isAllowed: needs('dashboard_orders_budgets') },
    { id: 'evaluations', label: 'Avaliações', icon: 'grading', group: 'contracts', target: ownTab('dashboard-contracts-evaluations'), isAllowed: needs('dashboard_contracts_evaluations') },
    { id: 'idleness', label: 'Ociosidade', icon: 'hourglass_empty', group: 'contracts', target: ownTab('team-shifts'), isAllowed: needs('dashboard_teams_shifts') },
];

/** Tela → item ativo do menu. `null` = é Gestão, mas não tem item próprio. `orders-dashboard` depende da aba. */
const ACTIVE_BY_SCREEN: Record<string, string | null> = {
    'management-central': 'central',
    'orders-dashboard': 'orders',
    'orders-dashboard-period': 'orders',
    'visits-dashboard': 'visits',
    'orders-daily-schedule': 'schedule',
    'budgets-dashboard': 'budgets',
    'ss-dashboard': 'requests',
    'ss-dashboard-period': 'requests',
    'grant-dashboard': 'timeline',
    'dashboard-orders-admin-calendar': 'calendar',
    'marketing-posts': 'marketing',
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

/** Aba principal de cada item; os demais usam o próprio nome da tela. */
const TAB_BY_ITEM: Record<string, string> = { orders: 'orders', requests: 'ss', visits: 'visits' };

export const getManagementTab = ({ id, target }: ManagementItem): string => TAB_BY_ITEM[id] ?? target.screen;

/** Abas que deixam o botão "Gestão" destacado. */
export const isManagementTab = (tab: string): boolean =>
    tab === 'leader-ranking' || Object.values(TAB_BY_ITEM).includes(tab) || isManagementScreen(tab);

const LAST_ITEM_KEY = 'last_management_item';

export const saveLastManagementItem = (id: string): void => {
    try { localStorage.setItem(LAST_ITEM_KEY, id); } catch { /* sem armazenamento: abre na tela padrão */ }
};

/** Última tela de Gestão aberta, se o usuário ainda tem acesso a ela. O logout apaga a memória. */
export const getLastManagementItem = (canView: CanView, isAdminSuper: boolean): ManagementItem | null => {
    let id: string | null = null;
    try { id = localStorage.getItem(LAST_ITEM_KEY); } catch { /* idem */ }
    return getManagementItems(canView, isAdminSuper).find(item => item.id === id) ?? null;
};

/** Sem última tela guardada, aba que o botão "Gestão" abre: OS's; sem acesso a ela, a primeira permitida desta ordem. */
const ENTRY_TABS: [permission: string, tab: string][] = [
    ['dashboard_orders', 'orders'],
    ['dashboard_services', 'ss'],
    ['dashboard_orders_visits', 'visits'],
    ['dashboard_units_assets_tags', 'dashboard-units-assets-tags'],
    ['dashboard_units_power_electric', 'dashboard-units-power-electric'],
    ['dashboard_contracts_evaluations', 'dashboard-contracts-evaluations'],
    ['dashboard_teams_shifts', 'team-shifts'],
    ['orders_daily_schedule', 'orders-daily-schedule'],
    ['dashboard_orders_budgets', 'budgets-dashboard'],
];

export const getManagementEntryTab = (canView: CanView): string | null =>
    ENTRY_TABS.find(([permission]) => canView(permission))?.[1] ?? null;
