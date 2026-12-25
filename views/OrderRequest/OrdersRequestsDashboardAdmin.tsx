import React, { useState, useEffect, useCallback, useMemo, useTransition, useRef } from 'react';
import { dropOtherCompanyCache, filtersKey, markCompanyScope, readAppliedFilters } from '../../utils/sharedOrderFilters';
import { LeadersLine } from '../../components/orderRequests/LeadersLine';
import { AnimatedValue, formatCount } from '../../components/ui/AnimatedValue';
import { SearchModeToggle } from '../../components/dashboards/SearchModeToggle';
import { User, OrderFilters, Order, Company } from '../../types';
import { dataService } from '../../services/dataService';
import { getDashboardRefreshRequestedAt } from '../../services/core/dashboardRefresh';
import { toast } from 'sonner';
import { usePermissions } from '../../contexts/PermissionsContext';
import { useClientScope } from '../../hooks/useClientScope';
import { systemsScopeOption } from '../../utils/clientScope';
import { sortOrders } from '../../utils/orderAttention';
import { useOrdersView } from '../../hooks/useOrdersView';
import { LayoutToggle, SortSelect } from '../../components/orderRequests/OrdersViewControls';
import { ToolbarButton } from '../../components/ui/ToolbarButton';
import { scheduleIdleTask } from '../../utils/scheduleIdleTask';
import { Select } from '../../components/ui/Select';
import { PageHeader } from '../../components/ui/PageHeader';
import { IconButton } from '../../components/ui/IconButton';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { CompanyAvatar } from '../../components/ui/CompanyAvatar';
import { OrderCardDetail } from '../../components/orderRequests/OrderRequestCardDetail';
import { OrderRequestCardListItem } from '../../components/orderRequests/OrderRequestCardListItem';
import { OrdersList } from '../../components/orderRequests/OrdersList';
import { ServiceRequestCardListItem } from '../../components/serviceRequests/ServiceRequestCardListItem';
import { Avatar } from '../../components/ui/Avatar';
import { UserAvatar } from '../../components/ui/UserAvatar';
import { useOrderFollow } from '../../hooks/useOrderFollow';
import { CompactFilterBar } from '../../components/filters/CompactFilterBar';
import { useUiVersion } from '../../contexts/UiVersionContext';
import { OrdersVisitsDashboardAdmin } from '../Dashboards/OrdersVisitsDashboardAdmin';
import { OrderVisit, OrderVisitTeam } from '../../types';
import { useDraggableScroll } from '../../hooks/useDraggableScroll';
import { OrdersListPDFButton } from '../../components/reports/OrdersListPDFButton';
import { ExcelExportButton } from '../../components/reports/ExcelExportButton';
import { RequestsListPDFButton } from '../../components/reports/RequestsListPDFButton';
import { RequestsExcelExportButton } from '../../components/reports/RequestsExcelExportButton';
import { FilterBarResponsive, FilterBarResponsiveHandle } from '../../components/ui/FilterBarResponsive';
import { ChevronButton } from '../../components/ui/ChevronButton';
import { Loading } from '../../components/ui/Loading';
import { Skeleton } from '../../components/ui/Skeleton';
import { Modal } from '../../components/ui/Modal';
import { TreeFilterModal } from '../../components/ui/TreeFilterModal';
import DashboardOrdersVisitsAdminListItem from '../../components/dashboards/ordersVisitsAdmin/DashboardOrdersVisitsAdminListItem';

// Sessão do app: busca automática só na primeira entrada; retornos usam cache + realtime.
let osDashboardSessionLoaded = false;
// Última carga deste dashboard — comparado com o carimbo de invalidação
// (ex.: cancelamento feito na tela de detalhe) para forçar refetch no retorno.
let osDashboardLastLoadedAt = 0;
// Filtros da lista em cache: se mudaram em outra tela, o retorno refaz a busca.
let osDashboardLoadedFilters = '';
const PROVIDER_HIDDEN_FILTERS = [
    'systemParentId', 'systemId',
    'unitTypeParentId', 'unitTypeId',
    'orderObjectId', 'causeReasonId', 'orderPlanId',
    'orderTeamId',
];
const clearProviderHiddenFilters = (filters: OrderFilters): OrderFilters => ({
    ...filters,
    systemParentId: [],
    systemId: [],
    unitTypeParentId: [],
    unitTypeId: [],
    orderObjectId: [],
    causeReasonId: [],
    orderPlanId: [],
    orderTeamId: [],
});
// Referência estável para "nenhuma equipe selecionada" — evita criar um array
// novo a cada render e disparar resets/renders desnecessários no TreeFilterModal.
const NO_TEAM_SELECTION: string[] = [];

const OrdersDashboardSkeleton: React.FC = () => (
    <div className="space-y-5 px-4 py-4" aria-hidden="true">
        {[0, 1, 2].map(section => (
            <section
                key={section}
                className="rounded-2xl border border-slate-200/50 bg-slate-50/70 p-4 dark:border-slate-700/30 dark:bg-slate-800/30"
            >
                <Skeleton variant="text" width="38%" height={24} className="mb-3" />
                <div className="flex gap-3 overflow-hidden pb-3">
                    {[0, 1, 2].map(card => (
                        <Skeleton
                            key={card}
                            variant="rectangular"
                            width={132}
                            height={44}
                            className="shrink-0"
                        />
                    ))}
                </div>
                <div className="flex gap-4 overflow-hidden">
                    {[0, 1].map(card => (
                        <div
                            key={card}
                            className="w-full min-w-[280px] rounded-2xl border border-slate-100 bg-white p-4 dark:border-slate-700 dark:bg-slate-900"
                        >
                            <Skeleton variant="text" width="44%" />
                            <Skeleton variant="text" width="76%" className="mt-3" />
                            <Skeleton variant="text" width="58%" className="mt-2" />
                        </div>
                    ))}
                </div>
            </section>
        ))}
    </div>
);

interface OrdersRequestsDashboardAdminProps {
    currentUser: User | null;
    onSelectOrder?: (order: Order) => void;
    onSelectVisit?: (visit: OrderVisit) => void;
    /** Abre o relatório de um ativo da visita (item de material no card de Visitas). */
    onOpenVisitAsset?: (ovaId: string) => void;
    onTrackUsers?: (company: Company, leaderIds?: string[]) => void;
    onCreateServiceRequest?: () => void;
    onNavigate?: (path: string) => void;
    onEdit?: (order: Order) => void;
    activeTab?: 'OS' | 'VISITAS';
    onFilterBarRef?: (ref: FilterBarResponsiveHandle | null) => void;
    onMobileFilterCountChange?: (tab: 'OS' | 'VISITAS', count: number) => void;
    /** Filtro por empresa provedora. Quando definido, todas as queries filtram por provider_company_id. */
    providerCompanyId?: string;
    /** Tela de destino do lado "Online" do switch Online x Período (ex.: 'services-history'). */
    onlineScreenKey?: string;
}

/**
 * OS's e Visitas ocupam a mesma posição no App: sem a `key`, o React reaproveitaria a montagem
 * ao trocar de aba, e a carga inicial e o Realtime da aba OS's não rodariam na volta.
 */
export const OrdersRequestsDashboardAdmin: React.FC<OrdersRequestsDashboardAdminProps> = (props) => (
    <OrdersRequestsDashboardTab key={props.activeTab ?? 'OS'} {...props} />
);

const OrdersRequestsDashboardTab: React.FC<OrdersRequestsDashboardAdminProps> = ({ currentUser, onSelectOrder, onSelectVisit, onOpenVisitAsset, onTrackUsers, onCreateServiceRequest, onNavigate, onEdit, activeTab = 'OS', onFilterBarRef, onMobileFilterCountChange, providerCompanyId, onlineScreenKey = 'orders-dashboard' }) => {

    // We removed the internal activeTab state and the header tabs. activeTab is now controlled by props.
    const isProviderMode = !!providerCompanyId;
    // Esta tela também é montada para a aba VISITAS (que renderiza
    // OrdersVisitsDashboardAdmin com consultas próprias). Nesse caso nenhuma
    // consulta/assinatura da aba OS's deve rodar. activeTab é fixo por montagem
    // (garantido pela `key` em OrdersRequestsDashboardAdmin).
    const isOsTab = activeTab === 'OS';
    const companyScope = providerCompanyId || '1';
    // Frozen for this mount: true on first entry of the app session and when a
    // mutation happened while this dashboard was unmounted (see dashboardRefresh).
    const [shouldInitialLoad] = React.useState(() => {
        // Escopo de empresa: se o snapshot em localStorage pertence a outra empresa
        // (ex.: logout/login sem reload da página), descarta o cache e força o
        // reload inicial com o filtro providerCompanyId da empresa atual.
        if (dropOtherCompanyCache(companyScope)) return true;
        return !osDashboardSessionLoaded || getDashboardRefreshRequestedAt() > osDashboardLastLoadedAt
            || filtersKey(readAppliedFilters()) !== osDashboardLoadedFilters;
    });
    useEffect(() => { markCompanyScope(companyScope); }, [companyScope]);
    const unscheduledSSScroll = useDraggableScroll();
    const openOSScroll = useDraggableScroll();
    const osSectorScroll = useDraggableScroll();
    const openOSCarouselScroll = useDraggableScroll();
    const leadersScroll = useDraggableScroll();
    const ssSectorScroll = useDraggableScroll();

    const { canCreate, canView } = usePermissions();
    const { isV2 } = useUiVersion();

    // Escopo de cliente do filtro SISTEMA (Fase 1D do plano de escopos por
    // cliente): undefined = sem corte (super admin); lista = clients_ids do
    // departamento do usuário. scopeReady trava as cargas de opções até resolver.
    const { clientIds, scopeReady } = useClientScope();
    const systemsScope = systemsScopeOption(clientIds);

    useEffect(() => {
        if (!isProviderMode) return;
        setAdvancedOrdersFilters(clearProviderHiddenFilters);
        setAppliedFilters(clearProviderHiddenFilters);
    }, [isProviderMode]);

    const filterBarRef = useRef<FilterBarResponsiveHandle>(null);
    const visitsFilterBarRef = useRef<FilterBarResponsiveHandle>(null);

    useEffect(() => {
        const activeRef = activeTab === 'VISITAS' ? visitsFilterBarRef.current : filterBarRef.current;
        onFilterBarRef?.(activeRef);
        return () => onFilterBarRef?.(null);
    }, [onFilterBarRef, activeTab]);

    const [searchQuery, setSearchQuery] = useState('');
    const [osFilterCount, setOsFilterCount] = useState(0);
    const [quickSearchValue, setQuickSearchValue] = useState('');
    const [isSearchingQuickly, setIsSearchingQuickly] = useState(false);
    // Data Cache (Persisted)
    const [recentRequests, setRecentRequests] = useState<Order[]>(() => {
        try {
            const saved = localStorage.getItem('cachedRecentRequests_v4');
            return saved ? JSON.parse(saved) : [];
        } catch { return []; }
    });

    const [isLoading, setIsLoading] = useState(() => {
        // Sem carga inicial nesta montagem ninguém desligaria o carregamento.
        if (!shouldInitialLoad) return false;
        // Only start loading if we have no cache to show
        const saved = localStorage.getItem('cachedRecentRequests_v4');
        return !(saved && JSON.parse(saved).length > 0);
    });

    // --- Completed OS ---
    type CompletedTemporalFilter = 'today' | 'yesterday' | 'thisWeek' | 'lastWeek' | 'thisMonth' | 'lastMonth';
    const [completedTemporalFilter, setCompletedTemporalFilter] = useState<CompletedTemporalFilter>(() => {
        const saved = localStorage.getItem('orders_dashboard_completed_temporal_filter');
        return (saved as CompletedTemporalFilter) || 'thisMonth';
    });
    const [completedOS, setCompletedOS] = useState<{ data: Order[]; total: number }>(() => {
        try {
            const saved = localStorage.getItem('osdash_cachedCompletedOS_v2');
            return saved ? JSON.parse(saved) : { data: [], total: 0 };
        } catch { return { data: [], total: 0 }; }
    });
    const [completedOSCounts, setCompletedOSCounts] = useState<Record<CompletedTemporalFilter, number>>(() => {
        try {
            const saved = localStorage.getItem('osdash_cachedCompletedOSCounts');
            if (saved) return JSON.parse(saved);
        } catch { }
        return {
            today: 0, yesterday: 0, thisWeek: 0, lastWeek: 0, thisMonth: 0, lastMonth: 0
        };
    });
    const completedOSScroll = useDraggableScroll();
    const completedOSCardsScroll = useDraggableScroll();
    const [teams, setTeams] = useState<any[]>(() => {
        try {
            const saved = localStorage.getItem('cachedTeams');
            return saved ? JSON.parse(saved) : [];
        } catch { return []; }
    });
    const [users, setUsers] = useState<User[]>(() => {
        try {
            const saved = localStorage.getItem('cachedUsers');
            return saved ? JSON.parse(saved) : [];
        } catch { return []; }
    });
    const [selectedStatusId, setSelectedStatusId] = useState<number | null>(null);
    const [selectedPeriod, setSelectedPeriod] = useState<string | null>('Todas');
    const [unitSubTypes, setUnitSubTypes] = useState<any[]>(() => {
        try {
            const saved = localStorage.getItem('cachedUnitSubTypes');
            return saved ? JSON.parse(saved) : [];
        } catch { return []; }
    });
    const [orderSubTypes, setOrderSubTypes] = useState<any[]>(() => {
        try {
            const saved = localStorage.getItem('cachedOrderSubTypes');
            return saved ? JSON.parse(saved) : [];
        } catch { return []; }
    });
    const [assetTagSubs, setAssetTagSubs] = useState<any[]>(() => {
        try {
            const saved = localStorage.getItem('cachedAssetTagSubs');
            return saved ? JSON.parse(saved) : [];
        } catch { return []; }
    });
    const [isOsAbertasOpen, setIsOsAbertasOpen] = useState(() => {
        const saved = localStorage.getItem('ordersSection_osAbertasOpen');
        return saved !== null ? JSON.parse(saved) : true;
    });
    const [isOsConcluidasOpen, setIsOsConcluidasOpen] = useState(() => {
        const saved = localStorage.getItem('ordersSection_osConcluidasOpen');
        return saved !== null ? JSON.parse(saved) : true;
    });
    const [isNaoProgramadasOpen, setIsNaoProgramadasOpen] = useState(() => {
        const saved = localStorage.getItem('ordersSection_naoProgramadasOpen');
        return saved !== null ? JSON.parse(saved) : true;
    });

    // Use the custom hook for follow functionality
    const { followedOrderIds, isOrderFollowed, toggleFollow } = useOrderFollow(currentUser?.id);

    // Pagination state for infinite scroll
    const [currentPage, setCurrentPage] = useState(() => {
        return Number(localStorage.getItem('cachedCurrentPage_v2')) || 0;
    });
    const [hasMore, setHasMore] = useState(() => {
        const saved = localStorage.getItem('cachedHasMore_v2');
        return saved ? saved === 'true' : true;
    });
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [isFiltering, setIsFiltering] = useState(false);
    const [modalVisit, setModalVisit] = useState<OrderVisit | null>(null);
    const [modalVisitTeam, setModalVisitTeam] = useState<OrderVisitTeam[]>([]);
    const [loadingLeaderId, setLoadingLeaderId] = useState<string | null>(null);
    // Seleção de equipes por empresa no card de líderes (avatar da empresa).
    // Sem entrada para a empresa = todas as equipes visíveis; array = só essas equipes (badge no avatar).
    const [leaderTeamSelections, setLeaderTeamSelections] = useState<Record<string, string[]>>(() => {
        try {
            const saved = localStorage.getItem('leaderCardTeamSelections');
            return saved ? JSON.parse(saved) : {};
        } catch { return {}; }
    });
    const [teamsModalCompanyId, setTeamsModalCompanyId] = useState<string | null>(null);
    // Card de líderes recolhível: libera área útil em telas baixas. Lembra a escolha;
    // na 1ª vez começa recolhido quando a tela tem menos de 740px de altura.
    const [leadersCollapsed, setLeadersCollapsed] = useState<boolean>(() => {
        try {
            const saved = localStorage.getItem('os_leaders_collapsed');
            if (saved !== null) return saved === 'true';
        } catch { }
        return typeof window !== 'undefined' && window.innerHeight < 740;
    });
    const toggleLeadersCollapsed = () => {
        setLeadersCollapsed(prev => {
            const next = !prev;
            try { localStorage.setItem('os_leaders_collapsed', String(next)); } catch { }
            return next;
        });
    };
    const selectedLeaderTeamsTotal = Object.values(leaderTeamSelections)
        .reduce((total, teams) => total + (Array.isArray(teams) ? teams.length : 0), 0);
    // Efeito de ping no avatar da empresa ao clicar (limpo por timeout)
    const [avatarPingCompanyId, setAvatarPingCompanyId] = useState<string | null>(null);
    const avatarPingTimeoutRef = useRef<number | null>(null);
    // Cache de todas as equipes (buscado sob demanda quando o filtro por departamento não cobre alguma equipe de líder)
    const [allTeamsCache, setAllTeamsCache] = useState<any[] | null>(null);
    const [totalOrders, setTotalOrders] = useState(() => {
        return Number(localStorage.getItem('cachedTotalOrders_v2')) || 0;
    });


    // Refs to access state inside stable useCallback without adding dependencies
    const recentRequestsRef = React.useRef<Order[]>(recentRequests);
    const currentPageRef = React.useRef(currentPage);

    // Sync refs with state
    useEffect(() => {
        recentRequestsRef.current = recentRequests;
    }, [recentRequests]);

    useEffect(() => {
        currentPageRef.current = currentPage;
    }, [currentPage]);

    // Scroll preservation
    const scrollContainerRef = React.useRef<HTMLDivElement>(null);
    const isLoadingMoreRef = React.useRef(false);

    // Advanced Filters State
    const [isFiltersModalOpen, setIsFiltersModalOpen] = useState(false);

    // UI Filters State (Persisted so user doesn't lose their selection)
    const [advancedOrdersFilters, setAdvancedOrdersFilters] = useState<OrderFilters>(() => {
        try {
            const saved = localStorage.getItem('advancedOrdersFilters');
            const filters = saved ? JSON.parse(saved) : {};
            return isProviderMode ? clearProviderHiddenFilters(filters) : filters;
        } catch (e) { return {}; }
    });

    // Applied Filters State (Persisted to restore view on return)
    const [appliedFilters, setAppliedFilters] = useState<OrderFilters>(() => {
        try {
            const saved = localStorage.getItem('appliedOrdersFilters');
            const filters = saved ? JSON.parse(saved) : {};
            return isProviderMode ? clearProviderHiddenFilters(filters) : filters;
        } catch (e) { return {}; }
    });

    // Control flag (Persisted)
    const [hasAppliedFilters, setHasAppliedFilters] = useState<boolean>(() => {
        // If we have applied and saved filters, we assume the user wants to see them
        const text = localStorage.getItem('hasAppliedOrdersFilters');
        return text === 'true';
    });

    const [filterOptions, setFilterOptions] = useState(() => {
        try {
            const saved = localStorage.getItem('cachedFilterOptions');
            if (saved) return { ...JSON.parse(saved), units: [] };
        } catch { }
        return {
            systems: [] as any[],
            subSystems: [] as any[],
            unitTypes: [] as any[],
            units: [] as any[],
            sectors: [] as any[],
            purposes: [] as any[],
            orderTypes: [] as any[],
            orderObjects: [] as any[],
            contracts: [] as any[],
            plans: [] as any[],
            teams: [] as any[],
            causeReasons: [] as any[]
        };
    });

    // Create SS State
    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

    // Selection Modal State
    const [unscheduledSS, setUnscheduledSS] = useState<Order[]>(() => {
        try {
            const saved = localStorage.getItem('osdash_cachedUnscheduledSS_v2');
            return saved ? JSON.parse(saved) : [];
        } catch { return []; }
    });

    const [openOS, setOpenOS] = useState<Order[]>(() => {
        try {
            const saved = localStorage.getItem('osdash_cachedOpenOS_v2');
            return saved ? JSON.parse(saved) : [];
        } catch { return []; }
    });

    const [osAssetTagId, setOsAssetTagId] = useState<string[]>(() => {
        try {
            const saved = localStorage.getItem('osdash_cachedOsAssetTagId');
            return saved ? JSON.parse(saved) : [];
        } catch { return []; }
    });
    const [ssAssetTagId, setSsAssetTagId] = useState<string[]>([]);
    const { isList, toggleLayout, ssSort, osSort, changeSort } = useOrdersView('osdash', isV2);
    const generateOS = onEdit && canCreate('orders_requests_create') ? onEdit : undefined;

    const [stats, setStats] = useState(() => {
        try {
            const saved = localStorage.getItem('osdash_cachedStats');
            if (saved) return JSON.parse(saved);
        } catch (e) { console.warn('Error reading stats from cache', e); }

        return {
            unscheduled: [
                { label: 'Hoje', count: 0, icon: 'today', color: 'text-primary' },
                { label: 'Ontem', count: 0, icon: 'history', color: 'text-primary' },
                { label: '2-7 dias', count: 0, icon: 'date_range', color: 'text-primary' },
                { label: '8-15 dias', count: 0, icon: 'date_range', color: 'text-primary' },
                { label: '16-30 dias', count: 0, icon: 'date_range', color: 'text-primary' },
                { label: '> 30 dias', count: 0, icon: 'calendar_month', color: 'text-primary' },
                { label: 'Todas', count: 0, icon: 'select_all', color: 'text-slate-500' },
            ],
            openOS: [
                { id: 2, label: 'Avaliação', count: 0, icon: 'assignment_late', color: 'text-yellow-500', bgColor: 'bg-yellow-500/10' },
                { id: 3, label: 'Autorizadas', count: 0, icon: 'check_circle', color: 'text-blue-500', bgColor: 'bg-blue-500/10' },
                { id: 4, label: 'Agendadas', count: 0, icon: 'calendar_month', color: 'text-indigo-500', bgColor: 'bg-indigo-500/10' },
                { id: 5, label: 'Execução', count: 0, icon: 'play_circle', color: 'text-green-500', bgColor: 'bg-green-500/10' },
                { id: 6, label: 'Suspensas', count: 0, icon: 'pause_circle', color: 'text-red-500', bgColor: 'bg-red-500/10' },
            ],
            ssSectorCounts: [] as Array<{ id: string, label: string, count: number }>,
            osSectorCounts: [] as Array<{ id: string, label: string, count: number }>
        };
    });

    useEffect(() => {
        localStorage.setItem('osdash_cachedStats', JSON.stringify(stats));
    }, [stats]);

    // Persist Filter State
    useEffect(() => {
        localStorage.setItem('advancedOrdersFilters', JSON.stringify(advancedOrdersFilters));
    }, [advancedOrdersFilters]);

    useEffect(() => {
        localStorage.setItem('appliedOrdersFilters', JSON.stringify(appliedFilters));
        if (isOsTab) osDashboardLoadedFilters = filtersKey(appliedFilters);
    }, [appliedFilters, isOsTab]);

    useEffect(() => {
        localStorage.setItem('hasAppliedOrdersFilters', String(hasAppliedFilters));
    }, [hasAppliedFilters]);

    useEffect(() => {
        localStorage.setItem('leaderCardTeamSelections', JSON.stringify(leaderTeamSelections));
    }, [leaderTeamSelections]);

    useEffect(() => () => {
        if (avatarPingTimeoutRef.current !== null) window.clearTimeout(avatarPingTimeoutRef.current);
    }, []);

    // Persist Data State (Moved here to ensure all state vars are declared)
    useEffect(() => {
        return scheduleIdleTask(() => {
            try {
                localStorage.setItem('cachedRecentRequests_v4', JSON.stringify(recentRequests));
                localStorage.setItem('cachedCurrentPage_v2', String(currentPage));
                localStorage.setItem('cachedHasMore_v2', String(hasMore));
                localStorage.setItem('cachedTotalOrders_v2', String(totalOrders));
                localStorage.setItem('osdash_cachedUnscheduledSS_v2', JSON.stringify(unscheduledSS));
                localStorage.setItem('osdash_cachedOpenOS_v2', JSON.stringify(openOS));
                localStorage.setItem('osdash_cachedOsAssetTagId', JSON.stringify(osAssetTagId));
                localStorage.setItem('osdash_cachedCompletedOS_v2', JSON.stringify(completedOS));
                localStorage.setItem('osdash_cachedCompletedOSCounts', JSON.stringify(completedOSCounts));
                localStorage.setItem('osdash_cacheCompanyScope', providerCompanyId || '1');
                localStorage.setItem('cachedTeams', JSON.stringify(teams));
                localStorage.setItem('cachedUsers', JSON.stringify(users));
                localStorage.setItem('cachedFilterOptions', JSON.stringify(filterOptions));
                localStorage.setItem('cachedUnitSubTypes', JSON.stringify(unitSubTypes));
                localStorage.setItem('cachedOrderSubTypes', JSON.stringify(orderSubTypes));
                localStorage.setItem('cachedAssetTagSubs', JSON.stringify(assetTagSubs));
            } catch (e) {
                console.error('💾 Dashboard: Erro ao salvar cache no localStorage', e);
            }
        });
    }, [recentRequests, currentPage, hasMore, totalOrders, unscheduledSS, openOS, osAssetTagId, completedOS, completedOSCounts, teams, users, filterOptions, unitSubTypes, orderSubTypes, assetTagSubs]);

    // --- Completed OS: Temporal Helper & Load ---
    const getCompletedTemporalDateRange = useCallback((filter: CompletedTemporalFilter): { start: string; end: string } => {
        // Datas AAAA-MM-DD no fuso de São Paulo: getCompletedOS acrescenta
        // T00:00:00 / T23:59:59 e status_at é hora local sem fuso. (Antes ia um
        // ISO em UTC e o Postgres descartava o "Z": períodos deslocados em 3 h.)
        const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
        const base = new Date(`${todayStr}T12:00:00Z`);
        const shift = (days: number) => {
            const d = new Date(base);
            d.setUTCDate(d.getUTCDate() + days);
            return d.toISOString().slice(0, 10);
        };
        const daysSinceMonday = (base.getUTCDay() + 6) % 7;
        const [year, month] = todayStr.split('-').map(Number);
        const ymd = (y: number, m: number, d: number) => {
            const dt = new Date(Date.UTC(y, m - 1, d, 12));
            return dt.toISOString().slice(0, 10);
        };

        switch (filter) {
            case 'today':
                return { start: todayStr, end: todayStr };
            case 'yesterday':
                return { start: shift(-1), end: shift(-1) };
            case 'thisWeek':
                return { start: shift(-daysSinceMonday), end: todayStr };
            case 'lastWeek':
                return { start: shift(-daysSinceMonday - 7), end: shift(-daysSinceMonday - 1) };
            case 'thisMonth':
                return { start: ymd(year, month, 1), end: todayStr };
            case 'lastMonth':
                // dia 0 do mês atual = último dia do mês anterior
                return { start: ymd(year, month - 1, 1), end: ymd(year, month, 0) };
            default:
                return { start: todayStr, end: todayStr };
        }
    }, []);

    const [isPendingCompleted, startCompletedTransition] = useTransition();

    const loadCompletedOS = useCallback(async () => {
        startCompletedTransition(async () => {
            try {
                const range = getCompletedTemporalDateRange(completedTemporalFilter);
                const result = await dataService.getCompletedOS({
                    startDate: range.start,
                    endDate: range.end,
                    pageSize: 200,
                    systemParentId: appliedFilters.systemParentId,
                    systemId: appliedFilters.systemId,
                    unitTypeParentId: appliedFilters.unitTypeParentId,
                    unitTypeId: appliedFilters.unitTypeId,
                    unitId: appliedFilters.unitId,
                    orderObjectId: appliedFilters.orderObjectId,
                    orderTypeId: appliedFilters.orderTypeId,
                    orderTypeSubId: appliedFilters.orderTypeSubId,
                    contractId: appliedFilters.contractId,
                    orderPlanId: appliedFilters.orderPlanId,
                    orderTeamId: appliedFilters.orderTeamId,
                    responsibleTeamId: appliedFilters.responsibleTeamId,
                    assetTagId: appliedFilters.assetTagId,
                    assetTagSubId: appliedFilters.assetTagSubId,
                    causeReasonId: appliedFilters.causeReasonId,
                    ...(providerCompanyId ? { providerCompanyId } : {}),
                });
                setCompletedOS(result);
            } catch (error) {
                console.error('Error loading completed OS:', error);
            }
        });
    }, [completedTemporalFilter, getCompletedTemporalDateRange, appliedFilters, providerCompanyId, startCompletedTransition]);

    useEffect(() => {
        localStorage.setItem('orders_dashboard_completed_temporal_filter', completedTemporalFilter);
    }, [completedTemporalFilter]);

    const completedOSMountHandled = React.useRef(false);
    useEffect(() => {
        if (!isOsTab) return;
        if (completedOSMountHandled.current) {
            loadCompletedOS();
            return;
        }
        completedOSMountHandled.current = true;
        if (shouldInitialLoad) loadCompletedOS();
    }, [loadCompletedOS, appliedFilters, shouldInitialLoad]);

    // Load counts on mount (first entry only) and when filters change
    const completedOSCountsMountHandled = React.useRef(false);
    const loadCompletedOSCounts = useCallback(async () => {
        try {
            // 1 chamada (RPC fn_orders_completed_counts) em vez de 6 consultas com count.
            const rpcCounts = await dataService.getCompletedOSCounts({
                systemParentId: appliedFilters.systemParentId,
                systemId: appliedFilters.systemId,
                unitTypeParentId: appliedFilters.unitTypeParentId,
                unitTypeId: appliedFilters.unitTypeId,
                unitId: appliedFilters.unitId,
                orderObjectId: appliedFilters.orderObjectId,
                orderTypeId: appliedFilters.orderTypeId,
                orderTypeSubId: appliedFilters.orderTypeSubId,
                contractId: appliedFilters.contractId,
                orderPlanId: appliedFilters.orderPlanId,
                orderTeamId: appliedFilters.orderTeamId,
                responsibleTeamId: appliedFilters.responsibleTeamId,
                assetTagId: appliedFilters.assetTagId,
                assetTagSubId: appliedFilters.assetTagSubId,
                causeReasonId: appliedFilters.causeReasonId,
                ...(providerCompanyId ? { providerCompanyId } : {}),
            });
            if (rpcCounts) {
                setCompletedOSCounts(rpcCounts);
                return;
            }

            // Fallback (migration 20261109 ainda não aplicada): uma consulta por período.
            const periods: CompletedTemporalFilter[] = ['today', 'yesterday', 'thisWeek', 'lastWeek', 'thisMonth', 'lastMonth'];
            const countResults = await Promise.all(
                periods.map(async (p) => {
                    const r = getCompletedTemporalDateRange(p);
                    const res = await dataService.getCompletedOS({
                        startDate: r.start,
                        endDate: r.end,
                        pageSize: 1,
                        systemParentId: appliedFilters.systemParentId,
                        systemId: appliedFilters.systemId,
                        unitTypeParentId: appliedFilters.unitTypeParentId,
                        unitTypeId: appliedFilters.unitTypeId,
                        unitId: appliedFilters.unitId,
                        orderObjectId: appliedFilters.orderObjectId,
                        orderTypeId: appliedFilters.orderTypeId,
                        orderTypeSubId: appliedFilters.orderTypeSubId,
                        contractId: appliedFilters.contractId,
                        orderPlanId: appliedFilters.orderPlanId,
                        orderTeamId: appliedFilters.orderTeamId,
                        responsibleTeamId: appliedFilters.responsibleTeamId,
                        assetTagId: appliedFilters.assetTagId,
                        assetTagSubId: appliedFilters.assetTagSubId,
                        causeReasonId: appliedFilters.causeReasonId,
                        ...(providerCompanyId ? { providerCompanyId } : {}),
                    });
                    return { period: p, count: res.total };
                })
            );
            const counts: Record<CompletedTemporalFilter, number> = { today: 0, yesterday: 0, thisWeek: 0, lastWeek: 0, thisMonth: 0, lastMonth: 0 };
            countResults.forEach(c => { counts[c.period] = c.count; });
            setCompletedOSCounts(counts);
        } catch (error) {
            console.error('Error loading completed OS counts:', error);
        }
    }, [getCompletedTemporalDateRange, appliedFilters, providerCompanyId]);

    useEffect(() => {
        if (!isOsTab) return;
        if (completedOSCountsMountHandled.current) {
            loadCompletedOSCounts();
            return;
        }
        completedOSCountsMountHandled.current = true;
        if (shouldInitialLoad) loadCompletedOSCounts();
    }, [loadCompletedOSCounts, shouldInitialLoad]);

    const leadersByCompany = React.useMemo(() => {
        const selectedContractIds = Array.isArray(appliedFilters.contractId)
            ? appliedFilters.contractId
            : appliedFilters.contractId ? [appliedFilters.contractId] : [];

        const relevantCompanyIds = new Set<string>();
        if (selectedContractIds.length > 0 && filterOptions.contracts.length > 0) {
            filterOptions.contracts
                .filter((c: any) => selectedContractIds.includes(String(c.id)))
                .forEach((c: any) => {
                    if (c.providerCompanyId) relevantCompanyIds.add(String(c.providerCompanyId));
                });
        }

        const activeLeaders = users
            .filter(u => u.isTeamLeader && u.statusId === 2)
            .filter(u => relevantCompanyIds.size === 0 || relevantCompanyIds.has(String(u.companyId || '')));

        const leaders = activeLeaders
            .filter(u => u.isAvailable || (u.ovIdInProgress && Number(u.ovIdInProgress) > 0))
            .sort((a, b) => (a.nameShort || a.nameFull || "").localeCompare(b.nameShort || b.nameFull || ""));

        const allLeadersByCompany: Record<string, User[]> = {};
        activeLeaders.forEach(leader => {
            const companyId = leader.companyId || 'unknown';
            if (!allLeadersByCompany[companyId]) allLeadersByCompany[companyId] = [];
            allLeadersByCompany[companyId].push(leader);
        });

        const grouped: Record<string, { companyId: string; companyName: string; companyLogoUrl?: string; leaders: User[]; allLeaders: User[] }> = {};

        leaders.forEach(leader => {
            const companyId = leader.companyId || 'unknown';
            if (!grouped[companyId]) {
                grouped[companyId] = {
                    companyId,
                    companyName: leader.companyName || 'Outras',
                    companyLogoUrl: leader.companyLogoUrl,
                    leaders: [],
                    allLeaders: allLeadersByCompany[companyId] || []
                };
            }
            grouped[companyId].leaders.push(leader);
        });

        // Filtro por equipe selecionada no avatar da empresa: líder sem teamId
        // permanece sempre visível; seleção vazia/ausente = todas as equipes.
        Object.values(grouped).forEach(group => {
            const selected = leaderTeamSelections[group.companyId];
            if (Array.isArray(selected) && selected.length > 0) {
                group.leaders = group.leaders.filter(l => !l.teamId || selected.includes(l.teamId));
            }
        });

        return Object.values(grouped);
    }, [users, appliedFilters.contractId, filterOptions.contracts, leaderTeamSelections]);

    // O carregamento de equipes é limitado ao departamento do usuário; se alguma equipe
    // de líder não estiver na lista, busca a lista completa uma única vez (cacheada).
    useEffect(() => {
        if (!teamsModalCompanyId || allTeamsCache) return;
        const group = leadersByCompany.find(g => g.companyId === teamsModalCompanyId);
        if (!group) return;
        const knownTeamIds = new Set(filterOptions.teams.map((t: any) => String(t.id)));
        const hasMissing = group.allLeaders.some(l => l.teamId && !knownTeamIds.has(String(l.teamId)));
        if (hasMissing) {
            dataService.getTeams()
                .then(setAllTeamsCache)
                .catch(err => console.error('Error fetching all teams for leader card filter:', err));
        }
    }, [teamsModalCompanyId, allTeamsCache, leadersByCompany, filterOptions.teams]);

    const leaderTeamsModalOptions = useMemo(() => {
        if (!teamsModalCompanyId) return [];
        const group = leadersByCompany.find(g => g.companyId === teamsModalCompanyId);
        if (!group) return [];
        const lookup = new Map<string, any>();
        [...(allTeamsCache || []), ...filterOptions.teams].forEach((t: any) => lookup.set(String(t.id), t));
        const teamIds = Array.from(new Set(group.allLeaders.map(l => l.teamId).filter(Boolean))) as string[];
        return teamIds
            .map(id => {
                const team = lookup.get(String(id));
                return {
                    value: String(id),
                    label: team?.name || team?.description || `Equipe ${id}`,
                    parentId: team?.parentId ? String(team.parentId) : undefined
                };
            })
            .sort((a, b) => a.label.localeCompare(b.label));
    }, [teamsModalCompanyId, leadersByCompany, allTeamsCache, filterOptions.teams]);

    const handleBusyLeaderClick = useCallback(async (leader: User) => {
        const visitId = leader.ovIdInProgress?.toString();
        if (!visitId) return;
        setLoadingLeaderId(leader.id);
        try {
            const raw = await dataService.getOrderVisitById(visitId);
            if (raw) {
                const row = raw as any;
                const mapped: OrderVisit = {
                    id: row.id?.toString() || visitId,
                    oId: row.o_id?.toString() || '',
                    ovMask: row.ov_mask || '',
                    ovStatusId: row.ov_status_id || 1,
                    ovCreatedAt: row.ov_created_at || '',
                    ovCreatedUserId: row.ov_created_user_id?.toString() || '',
                    ovProcessingId: row.ov_processing_id || 1,
                    ovTeamLeadId: row.ov_team_leader_id?.toString() || '',
                    ovStartedAt: row.ov_started_at,
                    ovEndedAt: row.ov_ended_at,
                    unitDescription: row.o_unit_description,
                    systemDescription: row.o_system_description,
                    clientName: row.client_name || row.o_client_name,
                    teamLeaderName: row.ov_team_leader_name_short,
                    statusDescription: row.ov_status_description,
                    processingDescription: row.ov_processing_description,
                    ovOStatusId: row.ov_o_status_id,
                    ovOStatusDescription: row.ov_o_status_description,
                    ovOSuspendedReasonDescription: row.ov_o_suspended_reason_description,
                    unitId: row.o_unit_id?.toString(),
                    orderMask: row.o_mask,
                    teamCode: row.o_team_code,
                    requestedServices: row.o_requested_services,
                    progress: row.ov_o_progress ? Math.round(parseFloat(row.ov_o_progress) * 100) : 0,
                    ovDurationHours: row.ov_duration_hours ? parseFloat(row.ov_duration_hours) : 0,
                    servicesValue: row.ov_services_value ? parseFloat(row.ov_services_value) : 0,
                    materialsValue: row.ov_materials_value ? parseFloat(row.ov_materials_value) : 0,
                    vehiclesValue: row.ov_vehicles_value ? parseFloat(row.ov_vehicles_value) : 0,
                    totalValue: row.ov_total_value ? parseFloat(row.ov_total_value) : 0,
                    priorityId: row.o_priority_id?.toString(),
                    priorityCode: row.o_priority_code,
                    priorityColor: row.o_priority_color,
                    contractDescription: row.o_contract_description || row.contract_description,
                    planDescription: row.o_plan_description || row.plan_description,
                    assetTagDescription: row.o_asset_tag_description || row.asset_tag_description,
                    assetTagSubDescription: row.o_asset_tag_sub_description || row.asset_tag_sub_description,
                    typeCode: row.o_type_code,
                    typeSubCode: row.o_type_sub_code,
                    objectCode: row.o_object_code,
                } as OrderVisit;
                setModalVisit(mapped);
                const teams = await dataService.getOrderVisitTeam(visitId);
                setModalVisitTeam(teams || []);
            }
        } catch (err) {
            console.error('Error loading visit for busy leader:', err);
        } finally {
            setLoadingLeaderId(null);
        }
    }, []);



    const parseDateString = (dateStr: string | Date) => {
        if (!dateStr) return null;
        if (dateStr instanceof Date) return dateStr;
        if (dateStr.includes('-')) return new Date(dateStr);
        const normalized = dateStr.replace(/,/g, '');
        const parts = normalized.split(' ');
        const datePart = parts[0];
        const timePart = parts[1] || '00:00:00';
        const [day, month, year] = datePart.split('/').map(Number);
        const [hours, minutes, seconds] = timePart.split(':').map(Number);
        if (isNaN(day) || isNaN(month) || isNaN(year)) return null;
        return new Date(year, month - 1, day, hours, minutes, seconds);
    };

    // Local Filtered list derived from cached full list
    const filteredOrders = React.useMemo(() => {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const yesterday = new Date(today);
        yesterday.setDate(today.getDate() - 1);
        const sevenDaysAgo = new Date(today);
        sevenDaysAgo.setDate(today.getDate() - 7);
        const fifteenDaysAgo = new Date(today);
        fifteenDaysAgo.setDate(today.getDate() - 15);
        const sixteenDaysAgo = new Date(today);
        sixteenDaysAgo.setDate(today.getDate() - 16);
        const thirtyDaysAgo = new Date(today);
        thirtyDaysAgo.setDate(today.getDate() - 30);

        return recentRequests.filter(o => {
            // Apply Period filter (Mostly for SS's)
            if (selectedPeriod) {
                if (o.parentId || o.statusId !== 1) return false;
                const date = parseDateString(o.date || o.createdDate || '');
                if (!date) return false;
                if (selectedPeriod === 'Todas') return true;
                if (selectedPeriod === 'Hoje') return date >= today;
                if (selectedPeriod === 'Ontem') return date >= yesterday && date < today;
                if (selectedPeriod === '2-7 dias') return date >= sevenDaysAgo && date < yesterday;
                if (selectedPeriod === '8-15 dias') return date >= fifteenDaysAgo && date < sevenDaysAgo;
                if (selectedPeriod === '16-30 dias') return date >= thirtyDaysAgo && date < fifteenDaysAgo;
                if (selectedPeriod === '> 30 dias') return date < thirtyDaysAgo;
                return true;
            }
            return true;
        });
    }, [recentRequests, selectedStatusId, selectedPeriod]);

    // Client-side filter for the unscheduled SS carousel by selected sector (assetTagId)
    const displayedUnscheduledSS = React.useMemo(() => {
        const sorted = isV2 ? sortOrders(unscheduledSS, ssSort) : unscheduledSS;
        if (ssAssetTagId.length === 0) return sorted;
        return sorted.filter(ss =>
            ss.assetTagId != null && ssAssetTagId.includes(ss.assetTagId.toString())
        );
    }, [unscheduledSS, ssAssetTagId, ssSort, isV2]);

    // Filtro de setor do carrossel de OS's abertas feito no cliente: o clique num
    // card de setor não recarrega a página. Sem setor clicado, vale o filtro de
    // setor do painel avançado (mesma prioridade de osEffectiveFilters).
    const displayedOpenOS = React.useMemo(() => {
        const advancedAssetTagId = appliedFilters.assetTagId;
        const activeAssetTagIds = (osAssetTagId.length > 0
            ? osAssetTagId
            : Array.isArray(advancedAssetTagId)
                ? advancedAssetTagId
                : advancedAssetTagId != null && advancedAssetTagId !== ''
                    ? [advancedAssetTagId]
                    : []
        ).map(String);
        const sorted = isV2 ? sortOrders(openOS, osSort) : openOS;
        if (activeAssetTagIds.length === 0) return sorted;
        return sorted.filter(os =>
            os.assetTagId != null && activeAssetTagIds.includes(os.assetTagId.toString())
        );
    }, [openOS, osAssetTagId, appliedFilters.assetTagId, osSort, isV2]);

    // Effective filters for reports - combining persisted filters with interactive dashboard filters
    const effectiveFilters = React.useMemo(() => {
        const filters: any = {
            ...appliedFilters,
            statusId: selectedStatusId || appliedFilters.statusId,
            period: selectedPeriod || appliedFilters.period,
            causeReasonId: appliedFilters.causeReasonId,
            ...(providerCompanyId ? { providerCompanyId } : {}),
        };
        return filters;
    }, [appliedFilters, selectedStatusId, selectedPeriod]);

    // Restricted filters specifically for Unscheduled SS's (to match dashboard widgets behavior)
    const ssEffectiveFilters = React.useMemo(() => {
        const filters: any = {
            systemParentId: appliedFilters.systemParentId,
            systemId: appliedFilters.systemId,
            unitTypeParentId: appliedFilters.unitTypeParentId,
            unitTypeId: appliedFilters.unitTypeId,
            unitId: appliedFilters.unitId,
            orderTypeId: appliedFilters.orderTypeId,
            orderTypeSubId: appliedFilters.orderTypeSubId,
            assetTagId: appliedFilters.assetTagId,
            assetTagSubId: appliedFilters.assetTagSubId,
            period: selectedPeriod || appliedFilters.period,
            causeReasonId: appliedFilters.causeReasonId,
            ...(providerCompanyId ? { providerCompanyId } : {}),
        };
        return filters;
    }, [appliedFilters, selectedPeriod]);

    const osEffectiveFilters = React.useMemo(() => {
        const filters: any = {
            systemParentId: appliedFilters.systemParentId,
            systemId: appliedFilters.systemId,
            unitTypeParentId: appliedFilters.unitTypeParentId,
            unitTypeId: appliedFilters.unitTypeId,
            unitId: appliedFilters.unitId,
            orderObjectId: appliedFilters.orderObjectId,
            orderTypeId: appliedFilters.orderTypeId,
            orderTypeSubId: appliedFilters.orderTypeSubId,
            contractId: appliedFilters.contractId,
            orderPlanId: appliedFilters.orderPlanId,
            orderTeamId: appliedFilters.orderTeamId,
            responsibleTeamId: appliedFilters.responsibleTeamId,
            priorityId: appliedFilters.priorityId,
            statusId: selectedStatusId ?? undefined,
            assetTagId: osAssetTagId.length > 0 ? osAssetTagId : appliedFilters.assetTagId,
            assetTagSubId: appliedFilters.assetTagSubId,
            causeReasonId: appliedFilters.causeReasonId,
            ...(providerCompanyId ? { providerCompanyId } : {}),
        };
        return filters;
    }, [appliedFilters, selectedStatusId, osAssetTagId]);

    const completedOSEffectiveFilters = React.useMemo(() => {
        const range = getCompletedTemporalDateRange(completedTemporalFilter);
        return {
            systemParentId: appliedFilters.systemParentId,
            systemId: appliedFilters.systemId,
            unitTypeParentId: appliedFilters.unitTypeParentId,
            unitTypeId: appliedFilters.unitTypeId,
            unitId: appliedFilters.unitId,
            orderObjectId: appliedFilters.orderObjectId,
            orderTypeId: appliedFilters.orderTypeId,
            orderTypeSubId: appliedFilters.orderTypeSubId,
            contractId: appliedFilters.contractId,
            orderPlanId: appliedFilters.orderPlanId,
            orderTeamId: appliedFilters.orderTeamId,
            responsibleTeamId: appliedFilters.responsibleTeamId,
            priorityId: appliedFilters.priorityId,
            statusId: 7,
            assetTagId: appliedFilters.assetTagId,
            assetTagSubId: appliedFilters.assetTagSubId,
            startDate: range.start,
            endDate: range.end,
            causeReasonId: appliedFilters.causeReasonId,
            ...(providerCompanyId ? { providerCompanyId } : {}),
        };
    }, [appliedFilters, completedTemporalFilter, getCompletedTemporalDateRange]);

    const fetchData = useCallback(async (
        loadMore: boolean = false,
        isManual: boolean = false,
        overrideFilters?: any
    ) => {
        const statusIdFromOverride = overrideFilters?.statusId !== undefined
            ? overrideFilters.statusId
            : selectedStatusId;
        const periodFromOverride = overrideFilters?.period !== undefined
            ? overrideFilters.period
            : selectedPeriod;
        const ssAssetTagFromOverride = overrideFilters?.assetTagId !== undefined
            ? overrideFilters.assetTagId
            : appliedFilters.assetTagId;

        const ordersListFilters: any = {
            ...appliedFilters,
            ...overrideFilters,
            statusId: statusIdFromOverride ?? undefined,
            period: statusIdFromOverride ? undefined : (periodFromOverride ?? undefined),
            assetTagId: statusIdFromOverride ? undefined : ssAssetTagFromOverride,
            ...(providerCompanyId ? { providerCompanyId } : {}),
        };
        delete ordersListFilters.osAssetTagId;

        try {
            let pageToFetch = 0;
            if (loadMore) {
                setIsLoadingMore(true);
                isLoadingMoreRef.current = true;
                pageToFetch = currentPageRef.current + 1;
            } else {
                if (isManual || recentRequests.length === 0) {
                    setIsLoading(true);
                }
                pageToFetch = 0;
            }

            let ordersResult: { data: Order[], hasMore: boolean, total: number };
            let statsResult: any = null;
            let unscheduledSSResult: Order[] = [];
            let openOSResult: Order[] = [];

            const restrictedSSFilters = {
                systemParentId: ordersListFilters.systemParentId,
                systemId: ordersListFilters.systemId,
                unitTypeParentId: ordersListFilters.unitTypeParentId,
                unitTypeId: ordersListFilters.unitTypeId,
                unitId: ordersListFilters.unitId,
                orderTypeId: ordersListFilters.orderTypeId,
                orderTypeSubId: ordersListFilters.orderTypeSubId,
                period: periodFromOverride ?? undefined,
                search: searchQuery || undefined,
                ...(providerCompanyId ? { providerCompanyId } : {}),
            };

            const unscheduledSSFilters = {
                ...restrictedSSFilters,
                assetTagId: ssAssetTagFromOverride,
                assetTagSubId: ordersListFilters.assetTagSubId,
            };

            // statsOSFilters: WITHOUT assetTagId so sector cards always show all sectors
            const statsOSFilters = {
                systemParentId: ordersListFilters.systemParentId,
                systemId: ordersListFilters.systemId,
                unitTypeParentId: ordersListFilters.unitTypeParentId,
                unitTypeId: ordersListFilters.unitTypeId,
                unitId: ordersListFilters.unitId,
                orderObjectId: ordersListFilters.orderObjectId,
                orderTypeId: ordersListFilters.orderTypeId,
                orderTypeSubId: ordersListFilters.orderTypeSubId,
                contractId: ordersListFilters.contractId,
                orderPlanId: ordersListFilters.orderPlanId,
                orderTeamId: ordersListFilters.orderTeamId,
                responsibleTeamId: ordersListFilters.responsibleTeamId,
                priorityId: ordersListFilters.priorityId,
                causeReasonId: ordersListFilters.causeReasonId,
                statusId: statusIdFromOverride ?? undefined,
                // assetTagId intentionally omitted — sector cards must always show all sectors
                search: searchQuery || undefined,
                ...(providerCompanyId ? { providerCompanyId } : {}),
            };

            // openOSFilters: sem assetTagId — o setor (cards ou filtro avançado) é aplicado
            // no cliente em displayedOpenOS, para o clique no card não refazer a busca.
            const openOSFilters = {
                ...statsOSFilters,
                assetTagSubId: ordersListFilters.assetTagSubId,
            };

            if (loadMore) {
                // When loading more, we ONLY need the next page of orders
                ordersResult = await dataService.getOrdersFilters({
                    search: searchQuery,
                    ...ordersListFilters,
                    page: pageToFetch,
                    pageSize: 50,
                    // total não é exibido aqui: evita o count exact em v_orders
                    skipCount: true
                });
            } else {
                // When filtering/loading initial, we execute ALL requests in parallel for maximum speed
                const [pOrders, pStats, pUnscheduled, pOpenOS] = await Promise.all([
                    dataService.getOrdersFilters({
                        search: searchQuery,
                        ...ordersListFilters,
                        page: 0,
                        pageSize: 50,
                        skipCount: true
                    }),
                    dataService.getDashboardStats(
                        { search: searchQuery, ...appliedFilters },
                        restrictedSSFilters,
                        statsOSFilters,   // uses filters WITHOUT assetTagId → all sectors always visible
                        undefined,
                        undefined,
                        undefined,
                        // Em modo provedor (company_id <> 1) a aba SS's não existe,
                        // então não executa as queries de SS.
                        isProviderMode
                    ),
                    isProviderMode
                        ? Promise.resolve([] as Order[])
                        : dataService.getUnscheduledSS(unscheduledSSFilters),
                    dataService.getOpenOS(openOSFilters)
                ]);

                ordersResult = pOrders;
                statsResult = pStats;
                unscheduledSSResult = pUnscheduled;
                openOSResult = pOpenOS;
            }

            const { data: orders, hasMore: moreAvailable, total } = ordersResult;

            if (loadMore) {
                const currentList = recentRequestsRef.current;
                const existingIds = new Set(currentList.map(r => r.id));
                const newItems = orders.filter(item => !existingIds.has(item.id));

                if (newItems.length > 0) {
                    setRecentRequests((prev: any[]) => [...prev, ...newItems]);
                    setCurrentPage(pageToFetch);
                    setHasMore(moreAvailable);
                } else {
                    setHasMore(false);
                }
                isLoadingMoreRef.current = false;
            } else {
                // Logic for initial load / filter update

                // 1. Update Stats
                if (statsResult) {
                    setStats({
                        unscheduled: [
                            { label: 'Hoje', count: statsResult.ssCounts.today, icon: 'today', color: 'text-primary' },
                            { label: 'Ontem', count: statsResult.ssCounts.yesterday, icon: 'history', color: 'text-primary' },
                            { label: '2-7 dias', count: statsResult.ssCounts.sevenDays, icon: 'date_range', color: 'text-primary' },
                            { label: '8-15 dias', count: statsResult.ssCounts.fifteenDays, icon: 'date_range', color: 'text-primary' },
                            { label: '16-30 dias', count: statsResult.ssCounts.between16And30, icon: 'date_range', color: 'text-primary' },
                            { label: '> 30 dias', count: statsResult.ssCounts.moreThan30, icon: 'calendar_month', color: 'text-primary' },
                            { label: 'Todas', count: (statsResult.ssCounts.today || 0) + (statsResult.ssCounts.yesterday || 0) + (statsResult.ssCounts.sevenDays || 0) + (statsResult.ssCounts.fifteenDays || 0) + (statsResult.ssCounts.between16And30 || 0) + (statsResult.ssCounts.moreThan30 || 0), icon: 'select_all', color: 'text-slate-500' },
                        ],
                        openOS: [
                            { id: 2, label: 'Avaliação', count: statsResult.osCounts[2] || 0, icon: 'assignment_late', color: 'text-yellow-500', bgColor: 'bg-yellow-500/10' },
                            { id: 3, label: 'Autorizadas', count: statsResult.osCounts[3] || 0, icon: 'check_circle', color: 'text-blue-500', bgColor: 'bg-blue-500/10' },
                            { id: 4, label: 'Agendadas', count: statsResult.osCounts[4] || 0, icon: 'calendar_month', color: 'text-indigo-500', bgColor: 'bg-indigo-500/10' },
                            { id: 5, label: 'Execução', count: statsResult.osCounts[5] || 0, icon: 'play_circle', color: 'text-green-500', bgColor: 'bg-green-500/10' },
                            { id: 6, label: 'Suspensas', count: statsResult.osCounts[6] || 0, icon: 'pause_circle', color: 'text-red-500', bgColor: 'bg-red-500/10' },
                        ],
                        ssSectorCounts: statsResult.ssSectorCounts || [],
                        osSectorCounts: statsResult.osSectorCounts || []
                    });
                }

                // 2. Update Unscheduled SS
                setUnscheduledSS(unscheduledSSResult);

                // 3. Update Open OS carousel
                setOpenOS(openOSResult);

                // 4. Update Main List
                setRecentRequests(orders);
                setHasMore(moreAvailable);
            }
            setTotalOrders(total);

        } catch (error) {
            console.error('Error fetching dashboard data:', error);
            toast.error('Erro ao carregar dados do dashboard');
        } finally {
            setIsLoading(false);
            setIsLoadingMore(false);
            setIsFiltering(false);
            isLoadingMoreRef.current = false;
        }
    }, [searchQuery, appliedFilters, selectedStatusId, selectedPeriod, hasAppliedFilters, recentRequests.length, providerCompanyId]);

    useEffect(() => {
        if (!isOsTab || !shouldInitialLoad || !scopeReady) return;
        const loadOptions = async () => {
            try {
                const results = await Promise.allSettled([
                    dataService.getSystemsParent(systemsScope),
                    dataService.getUnitTypesParent(),
                    dataService.getOrdersObjects(),
                    dataService.getOrderTypes(),
                    dataService.getPlans(),
                    currentUser ? dataService.getManagedContracts(currentUser.id.toString()) : dataService.getContracts(),
                    dataService.getTeams(undefined, currentUser?.departmentId),
                    dataService.getAssetTags('active'),
                    dataService.getOrderCauseReasons()
                ]);

                const getVal = (res: any, name: string) => {
                    if (res.status === 'rejected') {
                        console.error(`Failed to load ${name}:`, res.reason);
                        return [];
                    }
                    return res.value;
                };

                const contracts = getVal(results[5], 'contracts');

                setFilterOptions((prev: any) => ({
                    ...prev,
                    systems: getVal(results[0], 'systems'),
                    unitTypes: getVal(results[1], 'unitTypes'),
                    orderObjects: getVal(results[2], 'orderObjects'),
                    orderTypes: getVal(results[3], 'orderTypes'),
                    plans: getVal(results[4], 'plans'),
                    contracts,
                    teams: getVal(results[6], 'teams'),
                    units: [],
                    sectors: getVal(results[7], 'sectors'),
                    causeReasons: getVal(results[8], 'causeReasons')
                }));

                // Pré-selecionar todos os contratos gerenciados se o usuário não definiu nenhum
                if (contracts.length > 0) {
                    const defaultContractIds = contracts.map((c: any) => String(c.id));
                    setAdvancedOrdersFilters((prev: OrderFilters) => {
                        const hasContracts = Array.isArray(prev.contractId) && prev.contractId.length > 0;
                        if (!hasContracts) return { ...prev, contractId: defaultContractIds };
                        return prev;
                    });
                    setAppliedFilters((prev: OrderFilters) => {
                        const hasContracts = Array.isArray(prev.contractId) && prev.contractId.length > 0;
                        if (!hasContracts) return { ...prev, contractId: defaultContractIds };
                        return prev;
                    });
                }

                // Populate dashboard widgets with static data
                const teamsData = getVal(results[6], 'teams');
                setTeams(teamsData.slice(0, 8));

                // Fetch users separately if not in the initial batch, or add to the batch
                const usersData = await dataService.getUsers();
                setUsers(usersData);
            } catch (err) {
                console.error("Failed to load filter options", err);
            }
        };
        loadOptions();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [shouldInitialLoad, scopeReady]);

    useEffect(() => {
        if (!isOsTab) return;
        let active = true;
        const selectedContractIds = Array.isArray(advancedOrdersFilters.contractId)
            ? advancedOrdersFilters.contractId.map(String)
            : advancedOrdersFilters.contractId != null && advancedOrdersFilters.contractId !== ''
                ? [String(advancedOrdersFilters.contractId)]
                : [];
        const selectedContractClientIds = [...new Set<string>(
            (Array.isArray(filterOptions.contracts) ? filterOptions.contracts : [])
                .filter((contract: any) =>
                    selectedContractIds.length === 0 || selectedContractIds.includes(String(contract.id))
                )
                .map((contract: any) => contract.clientId)
                .filter((clientId: any) => clientId !== null && clientId !== undefined)
                .map((clientId: any) => String(clientId))
        )];

        if (!scopeReady || selectedContractClientIds.length === 0) {
            setFilterOptions((prev: any) => Array.isArray(prev.units) && prev.units.length === 0 ? prev : { ...prev, units: [] });
            return () => { active = false; };
        }

        dataService.getUnits('active', '', selectedContractClientIds)
            .then(units => {
                if (active) setFilterOptions((prev: any) => ({ ...prev, units }));
            })
            .catch(error => {
                console.error('Error loading units for selected contracts:', error);
                if (active) setFilterOptions((prev: any) => ({ ...prev, units: [] }));
            });

        return () => { active = false; };
    }, [advancedOrdersFilters.contractId, filterOptions.contracts, scopeReady]);

    useEffect(() => {
        // Aba VISITAS: sem consultas nem Realtime da aba OS's (ver isOsTab).
        if (!isOsTab) return;

        // 1. Refresh dashboard event
        const handleRefresh = () => fetchDataRef.current(false, false);
        window.addEventListener('refresh_dashboard', handleRefresh);

        // Atualização por realtime (OS/visitas), agrupada e econômica:
        //  • debounce de 2,5 s: rajadas de eventos viram 1 recarga;
        //  • com a aba/app em segundo plano não consulta — marca pendente e
        //    recarrega uma vez ao voltar a ficar visível;
        //  • usuários NÃO são recarregados aqui (a assinatura de users abaixo
        //    já cuida das bordas de status).
        let refreshTimeout: ReturnType<typeof setTimeout> | null = null;
        let refreshPending = false;
        const runRefresh = () => {
            refreshPending = false;
            fetchDataRef.current(false, false);
            loadCompletedOSRef.current?.();
            loadCompletedOSCountsRef.current?.();
        };
        const debouncedRefreshSecondary = () => {
            if (refreshTimeout) clearTimeout(refreshTimeout);
            refreshTimeout = setTimeout(() => {
                refreshTimeout = null;
                if (document.visibilityState === 'hidden') {
                    refreshPending = true;
                    return;
                }
                runRefresh();
            }, 2500);
        };
        const handleVisibility = () => {
            if (document.visibilityState === 'visible' && refreshPending) runRefresh();
        };
        document.addEventListener('visibilitychange', handleVisibility);

        // 2. Realtime subscription for orders
        const subscription = dataService.subscribeToOrders(() => {
            debouncedRefreshSecondary();
        });

        // 3. Realtime subscription for visits
        const visitSubscription = dataService.subscribeToVisits(() => {
            debouncedRefreshSecondary();
        });

        // 4. Realtime subscription for users (to update status borders)
        const userSubscription = dataService.subscribeToUsersThrottled(async () => {
            try {
                dataService.clearMetadataCache();
                const usersData = await dataService.getUsers();
                setUsers(usersData);
            } catch (err) {
                console.error("Failed to refresh users in realtime", err);
            }
        });

        // Initial load only on first entry of the app session; returns use cache + realtime
        if (shouldInitialLoad) {
            osDashboardSessionLoaded = true;
            osDashboardLastLoadedAt = Date.now();
            setIsFiltering(true);
            fetchDataRef.current(false, false);
        }

        return () => {
            window.removeEventListener('refresh_dashboard', handleRefresh);
            document.removeEventListener('visibilitychange', handleVisibility);
            if (refreshTimeout) clearTimeout(refreshTimeout);
            if (subscription) subscription.unsubscribe();
            if (visitSubscription) visitSubscription.unsubscribe();
            if (userSubscription) userSubscription.unsubscribe();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []); // Only on mount

    useEffect(() => {
        setCurrentPage(0);
        setHasMore(true);
    }, [searchQuery, selectedPeriod, selectedStatusId, appliedFilters]);

    // Persist Advanced Filters
    useEffect(() => {
        localStorage.setItem('advancedOrdersFilters', JSON.stringify(advancedOrdersFilters));
    }, [advancedOrdersFilters]);

    // Persist Applied Query State
    useEffect(() => {
        localStorage.setItem('appliedOrdersFilters', JSON.stringify(appliedFilters));
        localStorage.setItem('hasAppliedOrdersFilters', String(hasAppliedFilters));
    }, [appliedFilters, hasAppliedFilters]);

    // Recover unitSubTypes if unitTypeParentId exists on mount (first entry only; cached later)
    useEffect(() => {
        if (!isOsTab || !shouldInitialLoad || !scopeReady) return;
        const recoverOptions = async () => {
            if (advancedOrdersFilters.unitTypeParentId) {
                const ids = Array.isArray(advancedOrdersFilters.unitTypeParentId)
                    ? advancedOrdersFilters.unitTypeParentId
                    : [advancedOrdersFilters.unitTypeParentId];
                if (ids.length > 0) {
                    const results = await Promise.all(ids.map(id => dataService.getUnitTypes(id)));
                    setUnitSubTypes(results.flat());
                }
            }
            if (advancedOrdersFilters.systemParentId) {
                const ids = Array.isArray(advancedOrdersFilters.systemParentId)
                    ? advancedOrdersFilters.systemParentId
                    : [advancedOrdersFilters.systemParentId];
                if (ids.length > 0) {
                    const results = await Promise.all(ids.map(id => dataService.getSystems(id, systemsScope)));
                    setFilterOptions((prev: any) => ({ ...prev, subSystems: results.flat() }));
                }
            }
            if (advancedOrdersFilters.orderTypeId) {
                const ids = Array.isArray(advancedOrdersFilters.orderTypeId)
                    ? advancedOrdersFilters.orderTypeId
                    : [advancedOrdersFilters.orderTypeId];
                if (ids.length > 0) {
                    const results = await Promise.all(ids.map(id => dataService.getOrderSubTypesByType(id)));
                    setOrderSubTypes(results.flat());
                }
            }
            const sectorIds = [advancedOrdersFilters.assetTagId ?? []].flat();
            if (sectorIds.length > 0) {
                const results = await Promise.all(sectorIds.map(id => dataService.getAssetTagSubs(id, 'active')));
                setAssetTagSubs(results.flat());
            }
        };
        recoverOptions();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [shouldInitialLoad, scopeReady]);

    const sentinelRef = React.useRef<HTMLDivElement>(null);
    const fetchDataRef = React.useRef(fetchData);
    const loadCompletedOSRef = React.useRef(loadCompletedOS);
    const loadCompletedOSCountsRef = React.useRef(loadCompletedOSCounts);

    useEffect(() => { fetchDataRef.current = fetchData; }, [fetchData]);
    useEffect(() => { loadCompletedOSRef.current = loadCompletedOS; }, [loadCompletedOS]);
    useEffect(() => { loadCompletedOSCountsRef.current = loadCompletedOSCounts; }, [loadCompletedOSCounts]);

    useEffect(() => {
        const sentinel = sentinelRef.current;
        if (!sentinel) return;
        const observer = new IntersectionObserver((entries) => {
            const entry = entries[0];
            if (entry.isIntersecting && hasMore && !isLoadingMore && !isLoading) fetchDataRef.current(true);
        }, { root: null, rootMargin: '100px', threshold: 0.1 });
        observer.observe(sentinel);
        return () => { if (sentinel) observer.unobserve(sentinel); };
    }, [hasMore, isLoadingMore, isLoading]);

    const handleSystemChange = async (systemId: string | string[]) => {
        setAdvancedOrdersFilters((prev: OrderFilters) => ({ ...prev, systemParentId: systemId, systemId: [] }));
        if (systemId && (Array.isArray(systemId) ? systemId.length > 0 : true)) {
            const ids = Array.isArray(systemId) ? systemId : [systemId];
            const results = await Promise.all(ids.map(id => dataService.getSystems(id, systemsScope)));
            setFilterOptions((prev: any) => ({ ...prev, subSystems: results.flat() }));
        } else {
            setFilterOptions((prev: any) => ({ ...prev, subSystems: [] }));
        }
    };

    const handleOrderTypeChange = async (id: string | string[]) => {
        setAdvancedOrdersFilters((prev: OrderFilters) => ({ ...prev, orderTypeId: id, orderTypeSubId: [] }));
        if (id && (Array.isArray(id) ? id.length > 0 : true)) {
            const ids = Array.isArray(id) ? id : [id];
            const results = await Promise.all(ids.map(id => dataService.getOrderSubTypesByType(id)));
            setOrderSubTypes(results.flat());
        } else {
            setOrderSubTypes([]);
        }
    };

    const handleAssetTagChange = async (id: string | string[]) => {
        setAdvancedOrdersFilters((prev: OrderFilters) => ({ ...prev, assetTagId: id, assetTagSubId: [] }));
        if (id && (Array.isArray(id) ? id.length > 0 : true)) {
            const ids = Array.isArray(id) ? id : [id];
            const results = await Promise.all(ids.map((tagId) => dataService.getAssetTagSubs(tagId, 'active')));
            setAssetTagSubs(results.flat());
        } else {
            setAssetTagSubs([]);
        }
    };

    const handleParentUnitTypeChange = async (id: string | string[]) => {
        setAdvancedOrdersFilters((prev: OrderFilters) => ({ ...prev, unitTypeParentId: id, unitTypeId: [], unitId: [] }));
        if (id && (Array.isArray(id) ? id.length > 0 : true)) {
            const ids = Array.isArray(id) ? id : [id];
            const results = await Promise.all(ids.map(id => dataService.getUnitTypes(id)));
            setUnitSubTypes(results.flat());
        } else {
            setUnitSubTypes([]);
        }
    };

    const handleQuickSearch = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        if (!quickSearchValue.trim()) return;

        setIsSearchingQuickly(true);
        try {
            const order = await dataService.getOrderByMask(quickSearchValue.trim());
            if (order) {
                onSelectOrder?.(order);
                setQuickSearchValue('');
            } else {
                toast.error(`Nenhuma SS ou OS encontrada com a máscara: ${quickSearchValue}`);
            }
        } catch (error) {
            console.error('Quick search error:', error);
            toast.error('Erro ao realizar busca rápida');
        } finally {
            setIsSearchingQuickly(false);
        }
    };

    /** Aplica os filtros escolhidos; `false` = falta o contrato obrigatório. */
    const applyDraftFilters = (): boolean => {
        const selectedContracts = Array.isArray(advancedOrdersFilters.contractId) ? advancedOrdersFilters.contractId : [];
        if (selectedContracts.length === 0) {
            toast.error('Selecione ao menos um contrato para filtrar');
            return false;
        }
        const newFilters = { ...advancedOrdersFilters };
        setAppliedFilters(newFilters);
        setHasAppliedFilters(true);
        setIsFiltering(true);
        fetchData(false, true, newFilters);
        return true;
    };

    const leadersCount = leadersByCompany.reduce((total, group) => total + group.leaders.length, 0);
    const trackCompanyLeaders = (group: (typeof leadersByCompany)[number]) => {
        onTrackUsers?.({
            id: group.companyId,
            name: group.companyName,
            logoUrl: group.companyLogoUrl || '',
            emailSuffix: '',
            logoPath: '',
            logoName: '',
            status: 'active',
            category: '',
            phone: '',
            location: '',
            cnpj: '',
            contractCount: 0,
            code: ''
        }, group.leaders.map(l => String(l.id)));
    };
    // No estilo Novo o botão fica sempre à vista: sem líder disponível, a faixa explica por que está vazia.
    const showLeaders = isV2 || leadersByCompany.length > 0;
    const leadersToggle = showLeaders && (isV2 ? (
        <ToolbarButton
            label={leadersCollapsed ? 'Mostrar líderes' : 'Recolher líderes'}
            icon="groups"
            isActive={!leadersCollapsed}
            onClick={toggleLeadersCollapsed}
            aria-expanded={!leadersCollapsed}
            aria-controls="os-leaders-strip"
        >
            {leadersCount > 0 && <span className="tabular-nums">{leadersCount}</span>}
            <span aria-hidden="true" className={`material-symbols-outlined text-[18px] transition-transform duration-300 ${leadersCollapsed ? '' : 'rotate-180'}`}>expand_more</span>
            {leadersCollapsed && selectedLeaderTeamsTotal > 0 && (
                <span className="pointer-events-none absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-semibold text-on-brand">{selectedLeaderTeamsTotal}</span>
            )}
        </ToolbarButton>
    ) : (
        <button
            type="button"
            onClick={toggleLeadersCollapsed}
            aria-expanded={!leadersCollapsed}
            aria-controls="os-leaders-strip"
            title={leadersCollapsed ? 'Mostrar líderes' : 'Recolher líderes'}
            aria-label={leadersCollapsed ? 'Mostrar líderes' : 'Recolher líderes'}
            className={`relative flex items-center justify-center gap-0.5 h-[42px] px-2.5 rounded-xl border shadow-sm shrink-0 transition-colors cursor-pointer ${leadersCollapsed
                ? 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-primary'
                : 'bg-primary/10 border-primary/40 text-primary'}`}
        >
            <span className="material-symbols-outlined text-[18px]">groups</span>
            <span className={`material-symbols-outlined text-[18px] transition-transform duration-300 ${leadersCollapsed ? '' : 'rotate-180'}`}>expand_more</span>
            {leadersCollapsed && selectedLeaderTeamsTotal > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-primary text-white text-[9px] font-bold flex items-center justify-center shadow-md border border-white dark:border-slate-800 pointer-events-none">
                    {selectedLeaderTeamsTotal}
                </span>
            )}
        </button>
    ));

    const leadersStrip = (
        <>
            {/* Cards de Empresas / Líderes — recolhível (libera a área para o conteúdo) */}
            <div
                id="os-leaders-strip"
                className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${leadersCollapsed ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100'}`}
                aria-hidden={leadersCollapsed}
                inert={leadersCollapsed ? true : undefined}
            >
            <div className="min-h-0 overflow-hidden">
            <div
                className={`flex ${isV2 ? '' : 'gap-3'} overflow-x-auto no-scrollbar px-1 -mx-1 cursor-grab active:cursor-grabbing touch-auto`}
                ref={leadersScroll.ref}
                onMouseDown={leadersScroll.onMouseDown}
                onTouchStart={leadersScroll.onTouchStart}
                onClickCapture={leadersScroll.onClickCapture}>

                {leadersByCompany.length === 0 && (
                    <p className="flex min-h-11 items-center gap-2 px-1 text-label text-fg-muted">
                        <span aria-hidden="true" className="material-symbols-outlined text-[20px]">person_off</span>
                        {isLoading && users.length === 0 ? 'Carregando líderes...' : 'Nenhum líder disponível nas empresas dos contratos filtrados'}
                    </p>
                )}
                {isV2 ? (
                    <LeadersLine
                        groups={leadersByCompany}
                        selectedTeamCount={companyId => leaderTeamSelections[companyId]?.length || 0}
                        loadingLeaderId={loadingLeaderId}
                        onFilterTeams={setTeamsModalCompanyId}
                        onOpenVisit={handleBusyLeaderClick}
                        onTrack={canView('dashboard_orders_users_tracker') ? trackCompanyLeaders : undefined}
                    />
                ) : leadersByCompany.map((group) => {
                    const selectedTeamCount = leaderTeamSelections[group.companyId]?.length || 0;
                    return (
                    <div key={group.companyId} className="flex items-center gap-3 shrink-0 p-2 px-3 bg-white dark:bg-slate-800/40 rounded-[12px] border border-slate-100 dark:border-white/5 shadow-sm w-max max-w-none">
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                setAvatarPingCompanyId(group.companyId);
                                if (avatarPingTimeoutRef.current !== null) window.clearTimeout(avatarPingTimeoutRef.current);
                                avatarPingTimeoutRef.current = window.setTimeout(() => setAvatarPingCompanyId(null), 600);
                                setTeamsModalCompanyId(group.companyId);
                            }}
                            className="flex flex-col items-center shrink-0 border-r border-slate-100 dark:border-white/10 pr-3 cursor-pointer group/empresa transition-transform active:scale-95"
                            title={`Filtrar equipes — ${group.companyName}`}
                        >
                            <div className="relative">
                                {avatarPingCompanyId === group.companyId && (
                                    <span className="absolute -inset-1 rounded-[14px] bg-primary/30 animate-ping-button pointer-events-none z-10" />
                                )}
                                <CompanyAvatar src={group.companyLogoUrl} name={group.companyName} size="sm" className={`shrink-0 text-[10px] transition-transform ${avatarPingCompanyId === group.companyId ? 'scale-95' : 'group-hover/empresa:scale-105'}`} />
                                {selectedTeamCount > 0 && (
                                    <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-primary text-white text-[9px] font-bold flex items-center justify-center shadow-md border border-white dark:border-slate-800 pointer-events-none">
                                        {selectedTeamCount}
                                    </span>
                                )}
                            </div>
                            <span className="text-[9px] font-bold text-slate-500 dark:text-slate-400 text-center leading-none mt-1 truncate w-12 h-[14px] overflow-hidden">{group.companyName}</span>
                        </button>

                        <div className="flex gap-2.5">
                            {group.leaders.map((leader) => {
                                const isBusy = leader.ovIdInProgress && Number(leader.ovIdInProgress) > 0;
                                const isLoading = loadingLeaderId === leader.id;
                                return (
                                    <div
                                        key={leader.id}
                                        className={`flex flex-col items-center shrink-0 ${isBusy ? 'cursor-pointer' : 'cursor-default'}`}
                                        onClick={isBusy ? () => handleBusyLeaderClick(leader) : undefined}
                                    >
                                        <div className="relative group">
                                            <UserAvatar
                                                src={leader.avatarUrl}
                                                name={leader.nameShort || leader.nameFull || ''}
                                                size="sm"
                                                status={isBusy ? 'busy' : (leader.isAvailable ? 'available' : 'unavailable')}
                                                className={`shadow-sm transition-transform group-hover:scale-110 ${isLoading ? 'opacity-50' : ''}`}
                                            />
                                            {isLoading && (
                                                <div className="absolute inset-0 flex items-center justify-center rounded-full bg-slate-900/30">
                                                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                                </div>
                                            )}
                                        </div>
                                        <span className="text-[9px] font-bold text-slate-500 dark:text-slate-400 text-center leading-none mt-1 truncate w-12 h-[14px] overflow-hidden">
                                            {leader.nameShort || leader.nameFull}
                                        </span>
                                    </div>
                                );
                            })}
                            {group.leaders.length === 0 && (
                                <span className="text-[10px] text-slate-400 italic">Nenhum</span>
                            )}
                        </div>

                        {canView('dashboard_orders_users_tracker') && (
                            <div className="border-l border-slate-100 dark:border-white/10 pl-4 shrink-0 flex items-center justify-center">
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        trackCompanyLeaders(group);
                                    }}
                                    className="p-1 -mr-1 text-slate-400 hover:text-primary transition-colors flex items-center justify-center"
                                    title="Rastrear Usuários"
                                >
                                    <span className="material-symbols-outlined text-[18px]">location_on</span>
                                </button>
                            </div>
                        )}
                    </div>
                    );
                })}
            </div>
            </div>
            </div>

            {teamsModalCompanyId && (
                <TreeFilterModal
                    isOpen
                    onClose={() => setTeamsModalCompanyId(null)}
                    label="EQ.RESPONSAVEL"
                    title={`Filtrar equipes — ${leadersByCompany.find(g => g.companyId === teamsModalCompanyId)?.companyName || ''}`}
                    options={leaderTeamsModalOptions}
                    value={leaderTeamSelections[teamsModalCompanyId] || NO_TEAM_SELECTION}
                    onConfirm={(values) => {
                        setLeaderTeamSelections(prev => {
                            const next = { ...prev };
                            if (values.length > 0) next[teamsModalCompanyId] = values;
                            else delete next[teamsModalCompanyId];
                            return next;
                        });
                        setTeamsModalCompanyId(null);
                    }}
                />
            )}
        </>
    );

    return (
        <div className="flex flex-col h-full bg-slate-100 dark:bg-[#0f172a] animate-in fade-in duration-500 relative">

            {/* Unified Header with Tabs has been moved to the Main Layout Header in App.tsx */}

            {/* VISITS VIEW */}
            {activeTab === 'VISITAS' && currentUser && (
                <div className="flex-1 overflow-hidden">
                    <OrdersVisitsDashboardAdmin
                        currentUser={currentUser}
                        onSelectVisit={onSelectVisit || (() => { })}
                        onOpenVisitAsset={onOpenVisitAsset}
                        currentFilters={advancedOrdersFilters}
                        onFiltersChange={setAdvancedOrdersFilters}
                        appliedFilters={appliedFilters}
                        onAppliedFiltersChange={setAppliedFilters}
                        searchQuery={searchQuery}
                        onSearchQueryChange={setSearchQuery}
                        filterBarRef={visitsFilterBarRef}
                        onActiveFiltersChange={(count) => onMobileFilterCountChange?.('VISITAS', count)}
                    />
                </div>
            )}

            {/* OS VIEW (Existing Content) */}
            {activeTab === 'OS' && (
                <>
                    {/* Horizontal Filter Bar */}
                    {isV2 ? (
                        <div className="z-30 shrink-0">
                            <CompactFilterBar
                                draft={advancedOrdersFilters as Record<string, unknown>}
                                setDraft={setAdvancedOrdersFilters}
                                applied={appliedFilters as Record<string, unknown>}
                                onApply={applyDraftFilters}
                                isApplying={isLoading}
                                filterSelectOptions={filterOptions}
                                unitSubTypes={unitSubTypes}
                                assetTagSubOptions={assetTagSubs}
                                orderSubTypes={orderSubTypes}
                                handleSystemChange={handleSystemChange}
                                handleParentUnitTypeChange={handleParentUnitTypeChange}
                                handleOrderTypeChange={handleOrderTypeChange}
                                handleSectorChange={handleAssetTagChange}
                                hiddenFilters={isProviderMode ? PROVIDER_HIDDEN_FILTERS : []}
                                requireContract
                                search={{ value: quickSearchValue, onChange: setQuickSearchValue, onSubmit: () => { void handleQuickSearch(); }, isBusy: isSearchingQuickly }}
                                leading={<><LayoutToggle isList={isList} onToggle={toggleLayout} /><SearchModeToggle mode="online" onToggle={() => onNavigate?.('orders-dashboard-period')} />{leadersToggle}</>}
                                below={showLeaders && <div className={leadersCollapsed ? '' : 'px-4 pb-1'}>{leadersStrip}</div>}
                            />
                        </div>
                    ) : (
                    <div className="z-30 bg-white dark:bg-[#0f172a] border-b border-slate-200 dark:border-slate-800 shadow-sm shrink-0">
                        <div className="flex flex-col p-4">
                            {/* Filters Row */}
                            <div className={`flex items-center gap-2 transition-[padding] duration-300 ${leadersByCompany.length > 0 && !leadersCollapsed ? 'pb-2' : 'pb-0'}`}>
                                {/* Modo de pesquisa: botão único que alterna entre em aberto e período */}
                                <SearchModeToggle mode="online" onToggle={() => onNavigate?.('orders-dashboard-period')} />
                                {leadersToggle}
                                <div className="ml-auto flex items-center gap-2 md:hidden shrink-0">
                                    <form onSubmit={handleQuickSearch} className="relative group flex items-center">
                                        <input aria-label="Buscar SS/OS"
                                            type="text"
                                            value={quickSearchValue}
                                            onChange={(e) => setQuickSearchValue(e.target.value)}
                                            placeholder="Buscar SS/OS"
                                            className="block w-32 sm:w-40 h-[42px] pl-3.5 pr-10 text-sm rounded-[12px] border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-sm outline-none transition-all"
                                        />
                                        <button
                                            type="submit"
                                            disabled={isSearchingQuickly || !quickSearchValue.trim()}
                                            className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-slate-400 hover:text-primary transition-colors disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                                            title="Pesquisar SS/OS"
                                        >
                                            <span className={`material-symbols-outlined text-[20px] ${isSearchingQuickly ? 'animate-spin' : ''}`}>
                                                {isSearchingQuickly ? 'progress_activity' : 'search'}
                                            </span>
                                        </button>
                                    </form>
                                    <button
                                        onClick={() => filterBarRef.current?.openMobileFilters()}
                                        className="relative flex items-center justify-center h-[42px] w-[42px] bg-primary text-white hover:bg-blue-600 shadow-md rounded-full transition-all duration-200 active:scale-[0.97] active:brightness-95 font-bold flex-shrink-0 cursor-pointer select-none"
                                        title="Filtros"
                                    >
                                        <span className="material-symbols-outlined text-[20px]">filter_list</span>
                                        {osFilterCount > 0 && (
                                            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] flex items-center justify-center bg-red-500 text-white text-[9px] font-black rounded-full px-1 shadow-sm">
                                                {osFilterCount}
                                            </span>
                                        )}
                                    </button>
                                </div>
                                <FilterBarResponsive
                                    ref={filterBarRef}
                                    advancedFilters={advancedOrdersFilters}
                                    setAdvancedFilters={setAdvancedOrdersFilters}
                                    filterSelectOptions={filterOptions}
                                    handleSystemChange={handleSystemChange}
                                    handleParentUnitTypeChange={handleParentUnitTypeChange}
                                    handleOrderTypeChange={handleOrderTypeChange}
                                    handleSectorChange={handleAssetTagChange}
                                    unitSubTypes={unitSubTypes}
                                    assetTagSubOptions={assetTagSubs}
                                    orderSubTypes={orderSubTypes}
                                    hiddenFilters={isProviderMode ? PROVIDER_HIDDEN_FILTERS : []}
                                    requireContract
                                    onActiveFiltersChange={(count) => { setOsFilterCount(count); onMobileFilterCountChange?.('OS', count); }}
                                    onApply={applyDraftFilters}
                                />
                                <button
                                    onClick={applyDraftFilters}
                                    disabled={isLoading}
                                    className="hidden md:inline-flex items-center justify-center gap-2 h-12 px-6 font-semibold rounded-lg transition-all focus:outline-none focus:ring-2 focus:ring-offset-2 bg-primary hover:bg-blue-600 text-white shadow-lg shadow-primary/20 active:scale-[0.98] disabled:opacity-70 disabled:cursor-not-allowed shrink-0"
                                >
                                    <span className={`material-symbols-outlined text-xl ${isLoading ? 'animate-spin' : ''}`}>
                                        {isLoading ? 'progress_activity' : 'filter_list'}
                                    </span>
                                    <span className="tracking-wide text-sm font-bold uppercase">{isLoading ? 'Filtrando...' : 'Filtrar'}</span>
                                </button>
                            </div>

                            {leadersStrip}
                        </div>
                    </div>
                    )}

                    {/* ── Filtering overlay ── */}
                    {isFiltering && recentRequests.length > 0 && (
                        <div className="absolute inset-0 z-40 pointer-events-none flex flex-col">
                            {/* Top progress bar */}
                            <div className="h-[3px] w-full shrink-0 overflow-hidden bg-primary/10">
                                <div
                                    className="h-full w-[40%]"
                                    style={{
                                        animation: 'loading-bar 1.5s infinite linear',
                                        background: 'linear-gradient(90deg, transparent, var(--color-primary), transparent)'
                                    }}
                                />
                            </div>
                            {/* Content dimming + centered banner */}
                            <div className="flex-1 bg-slate-900/10 dark:bg-black/20 backdrop-blur-[1px] flex items-center justify-center">
                                <div className="flex items-center gap-3 px-5 py-3 bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700">
                                    <div className="relative flex items-center justify-center w-10 h-10">
                                        <div className="absolute inset-0 rounded-full bg-primary/10 animate-ping" />
                                        <img
                                            src="/siges_logo.png"
                                            alt="SIGES"
                                            className="w-10 h-10 object-contain animate-spin"
                                            style={{ animationDuration: '1.2s', animationTimingFunction: 'linear' }}
                                        />
                                    </div>
                                    <div className="flex flex-col">
                                        <span className="text-[13px] font-black text-slate-900 dark:text-white uppercase tracking-wider">Atualizando dados</span>
                                        <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 tracking-wide">Carregando dados...</span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    <div ref={scrollContainerRef} className="flex-1 overflow-y-auto no-scrollbar pt-2 pb-[calc(7rem+env(safe-area-inset-bottom))] md:pb-6">
                        {isLoading && recentRequests.length === 0 ? (
                            <div role="status" aria-label="Carregando ordens de serviço">
                                <OrdersDashboardSkeleton />
                            </div>
                        ) : (
                            <>
                        {!isProviderMode && (
                        <div className="mx-4 mb-4 rounded-2xl bg-slate-50/70 dark:bg-slate-800/30 border border-slate-200/50 dark:border-slate-700/30 p-4">
                            <section className="pt-1 pb-0">
                                <div className="flex items-center gap-2 mb-2 px-1">
                                    <h2 className="font-extrabold text-slate-900 dark:text-white text-lg shrink-0">SS's Não Programadas</h2>
                                    {isV2 && isNaoProgramadasOpen && <SortSelect label="Ordem das SS's" value={ssSort} onChange={sort => changeSort('ss', sort, unscheduledSSScroll.ref.current)} />}
                                    <ChevronButton
                                        isOpen={isNaoProgramadasOpen}
                                        onToggle={() => setIsNaoProgramadasOpen(prev => { const next = !prev; localStorage.setItem('ordersSection_naoProgramadasOpen', JSON.stringify(next)); return next; })}
                                        className={`shrink-0 ${isV2 && isNaoProgramadasOpen ? '' : 'ml-auto'}`}
                                    />
                                </div>
                                <div className="flex items-center gap-4 overflow-x-auto no-scrollbar pt-3 pb-3 px-1 cursor-grab active:cursor-grabbing touch-auto w-full">
                                    <div className="flex gap-3 shrink-0">
                                        {stats.unscheduled.map((item, idx) => (
                                            <div key={idx} onClick={() => {
                                                const clickedPeriod = item.label;
                                                setSelectedPeriod(clickedPeriod);
                                                setIsNaoProgramadasOpen(true);
                                                localStorage.setItem('ordersSection_naoProgramadasOpen', JSON.stringify(true));
                                                setAdvancedOrdersFilters((prev: OrderFilters) => ({ ...prev, assetTagId: [] }));
                                                setAppliedFilters((prev: OrderFilters) => ({ ...prev, assetTagId: [] }));
                                                fetchData(false, true, { ...appliedFilters, period: clickedPeriod, assetTagId: [] });
                                            }}
                                                className={`backdrop-blur-sm p-2 px-3 rounded-[12px] border shadow-sm hover:shadow-md transition-all group shrink-0 w-max cursor-pointer flex items-center gap-2 relative
                                        ${selectedPeriod === item.label ? 'bg-primary/5 border-primary ring-2 ring-primary ring-offset-2 dark:ring-offset-slate-900' : 'bg-white dark:bg-slate-800/40 border-slate-100 dark:border-white/5'}
                                        ${item.label === 'Hoje' && item.count > 0 ? 'ring-2 ring-red-500/50 animate-pulse' : ''}
                                    `}>
                                                <span className={`material-symbols-outlined text-[16px] ${selectedPeriod === item.label ? 'text-primary' : 'text-slate-400'} ${item.color}`}>{item.icon}</span>
                                                <p className={`text-[10px] font-bold ${selectedPeriod === item.label ? 'text-primary' : 'text-slate-500 dark:text-slate-400'}`}>{item.label}</p>
                                                <span className={`text-[14px] leading-none font-black ${item.label === 'Hoje' && item.count > 0 ? 'text-red-500' : 'text-slate-900 dark:text-white'}`}><AnimatedValue memoryKey={`os-painel:0:${item.label}`} value={Number(item.count) || 0} format={formatCount} /></span>
                                                {item.label === 'Hoje' && item.count > 0 && (
                                                    <span className="absolute -top-1 -right-1 flex h-3 w-3">
                                                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                                                        <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span>
                                                    </span>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0 ml-auto">
                                        <RequestsListPDFButton
                                            filters={ssEffectiveFilters}
                                            searchQuery={searchQuery}
                                            totalCount={
                                                selectedPeriod
                                                    ? (stats.unscheduled.find(p => p.label === selectedPeriod)?.count || 0)
                                                    : stats.unscheduled.reduce((acc, curr) => acc + curr.count, 0)
                                            }
                                        />
                                        <RequestsExcelExportButton
                                            filters={ssEffectiveFilters}
                                            searchQuery={searchQuery}
                                            filename="relatorio-ss"
                                            title="EXCEL"
                                            totalCount={
                                                selectedPeriod
                                                    ? (stats.unscheduled.find(p => p.label === selectedPeriod)?.count || 0)
                                                    : stats.unscheduled.reduce((acc, curr) => acc + curr.count, 0)
                                            }
                                        />
                                    </div>
                                </div>

                                {isNaoProgramadasOpen && stats.ssSectorCounts && stats.ssSectorCounts.length > 0 && (
                                    <div className="flex items-center gap-3 pb-3 min-w-0">
                                        <span className="text-[11px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest shrink-0">Setores</span>
                                        <div className="flex gap-3 overflow-x-auto no-scrollbar px-1 py-1.5 cursor-grab active:cursor-grabbing touch-auto flex-1 min-w-0"
                                            ref={ssSectorScroll.ref}
                                            onMouseDown={ssSectorScroll.onMouseDown}
                                            onTouchStart={ssSectorScroll.onTouchStart}
                                            onClickCapture={ssSectorScroll.onClickCapture}>
                                            {stats.ssSectorCounts.map((item, idx) => {
                                                const isSelected = ssAssetTagId.includes(item.id);

                                                return (
                                                    <div key={idx} onClick={() => {
                                                        const newAssetTagId = isSelected
                                                            ? ssAssetTagId.filter((id) => id !== item.id)
                                                            : [...ssAssetTagId, item.id];
                                                        setSsAssetTagId(newAssetTagId);
                                                    }}
                                                        className={`backdrop-blur-sm p-2 px-3 rounded-[12px] border shadow-sm hover:shadow-md transition-all group shrink-0 w-auto min-w-[140px] max-w-[200px] cursor-pointer flex items-center justify-between gap-3
                                                    ${isSelected ? 'bg-primary/5 border-primary ring-2 ring-primary ring-offset-2 dark:ring-offset-slate-900' : 'bg-white dark:bg-slate-800/40 border-slate-100 dark:border-white/5'}
                                                `}>
                                                        <p className={`text-[10px] font-bold truncate flex-1 ${isSelected ? 'text-primary' : 'text-slate-500 dark:text-slate-400'}`} title={item.label}>
                                                            {item.label}
                                                        </p>
                                                        <span className="text-[14px] leading-none font-black text-slate-900 dark:text-white shrink-0"><AnimatedValue memoryKey={`os-painel:1:${item.label}`} value={Number(item.count) || 0} format={formatCount} /></span>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}
                            </section>

                            {isList && isNaoProgramadasOpen && displayedUnscheduledSS.length > 0 && (
                                <OrdersList
                                    label="SS's não programadas"
                                    record="SS"
                                    phase="unscheduled"
                                    orders={displayedUnscheduledSS}
                                    onSelect={onSelectOrder}
                                    followedIds={followedOrderIds}
                                    onToggleFollow={toggleFollow}
                                    onGenerateOS={generateOS}
                                />
                            )}
                            {!isList && isNaoProgramadasOpen && displayedUnscheduledSS.length > 0 && (
                                <section className="py-0">

                                    <div className="flex gap-4 overflow-x-auto no-scrollbar pt-2 pb-[15px] px-1 -mx-1 cursor-grab active:cursor-grabbing touch-auto"
                                        ref={unscheduledSSScroll.ref}
                                        onMouseDown={unscheduledSSScroll.onMouseDown}
                                        onTouchStart={unscheduledSSScroll.onTouchStart}
                                        onClickCapture={unscheduledSSScroll.onClickCapture}>
                                        {displayedUnscheduledSS.map((ss) => (
                                            <div key={ss.id} className="min-w-[352px] max-w-[352px] shrink-0 h-auto" style={{ contentVisibility: 'auto', containIntrinsicSize: '0 420px' }}>
                                                <ServiceRequestCardListItem
                                                    order={ss}
                                                    onClick={() => onSelectOrder?.(ss)}
                                                    isFollowed={followedOrderIds.includes(ss.id)}
                                                    onToggleFollow={() => toggleFollow(ss.id)}
                                                    onGenerateOS={generateOS && (() => generateOS(ss))}
                                                />
                                            </div>
                                        ))}
                                    </div>
                                </section>
                            )}
                        </div>
                        )}

                        <div className="mx-4 mb-4 rounded-2xl bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200/50 dark:border-blue-800/30 p-4">
                            <section className="py-0 mt-0">
                                {(() => {
                                    // Priority: selected sectors > selected status > total
                                    // osSectorCounts is fetched with statusId but WITHOUT assetTagId,
                                    // so sector counts already reflect the active status filter.
                                    const osTotalCount = osAssetTagId.length > 0
                                        ? stats.osSectorCounts
                                            .filter(s => osAssetTagId.includes(s.id))
                                            .reduce((acc, s) => acc + s.count, 0)
                                        : selectedStatusId
                                            ? (stats.openOS.find(s => s.id === selectedStatusId)?.count || 0)
                                            : stats.openOS.reduce((acc, curr) => acc + curr.count, 0);

                                    return (
                                        <>
                                            <div className="flex items-center gap-2 mb-2 px-1">
                                                <h2 className="font-extrabold text-slate-900 dark:text-white text-lg shrink-0">OS's Abertas</h2>
                                                {isV2 && isOsAbertasOpen && <SortSelect label="Ordem das OS's" value={osSort} onChange={sort => changeSort('os', sort, openOSCarouselScroll.ref.current)} />}
                                                <ChevronButton
                                                    isOpen={isOsAbertasOpen}
                                                    onToggle={() => setIsOsAbertasOpen(prev => { const next = !prev; localStorage.setItem('ordersSection_osAbertasOpen', JSON.stringify(next)); return next; })}
                                                    className={`shrink-0 ${isV2 && isOsAbertasOpen ? '' : 'ml-auto'}`}
                                                />
                                            </div>
                                            <div className="flex items-center gap-4 overflow-x-auto no-scrollbar pt-3 pb-3 px-1 cursor-grab active:cursor-grabbing touch-auto w-full"
                                                ref={openOSScroll.ref}
                                                onMouseDown={openOSScroll.onMouseDown}
                                                onTouchStart={openOSScroll.onTouchStart}
                                                onClickCapture={openOSScroll.onClickCapture}>

                                                <div className="flex gap-3 shrink-0">

                                                    {stats.openOS.map((item, idx) => (
                                                        <div key={idx} onClick={() => {
                                                            const newStatusId = selectedStatusId === item.id ? null : item.id;
                                                            setSelectedStatusId(newStatusId);
                                                            setOsAssetTagId([]);
                                                            setIsOsAbertasOpen(true);
                                                            localStorage.setItem('ordersSection_osAbertasOpen', JSON.stringify(true));
                                                            fetchData(false, true, { ...appliedFilters, statusId: newStatusId, osAssetTagId: [] });
                                                        }}
                                                            className={`backdrop-blur-sm p-2 px-3 rounded-[12px] border shadow-sm hover:shadow-md transition-all group shrink-0 w-max cursor-pointer flex items-center gap-2 relative
                                                    ${selectedStatusId === item.id ? 'bg-primary/5 border-primary ring-2 ring-primary ring-offset-2 dark:ring-offset-slate-900' : 'bg-white dark:bg-slate-800/40 border-slate-100 dark:border-white/5'}
                                                    ${item.label === 'Execução' && item.count > 0 ? 'ring-2 ring-green-500/50 animate-pulse' : ''}
                                                `}>
                                                            <span className={`material-symbols-outlined text-[16px] ${selectedStatusId === item.id ? 'text-primary' : 'text-slate-400'} ${item.color || ''}`}>{item.icon}</span>
                                                            <p className={`text-[10px] font-bold ${selectedStatusId === item.id ? 'text-primary' : 'text-slate-500 dark:text-slate-400'}`}>{item.label}</p>
                                                            <span className={`text-[14px] leading-none font-black ${item.label === 'Execução' && item.count > 0 ? 'text-green-500' : 'text-slate-900 dark:text-white'}`}><AnimatedValue memoryKey={`os-painel:2:${item.label}`} value={Number(item.count) || 0} format={formatCount} /></span>
                                                            {item.label === 'Execução' && item.count > 0 && (
                                                                <span className="absolute -top-1 -right-1 flex h-3 w-3">
                                                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                                                                    <span className="relative inline-flex rounded-full h-3 w-3 bg-green-500"></span>
                                                                </span>
                                                            )}
                                                        </div>
                                                    ))}
                                                </div>

                                                <div className="flex items-center gap-2 shrink-0 ml-auto">
                                                    <OrdersListPDFButton
                                                        filters={osEffectiveFilters}
                                                        searchQuery={searchQuery}
                                                        totalCount={osTotalCount}
                                                    />
                                                    <ExcelExportButton
                                                        filters={osEffectiveFilters}
                                                        searchQuery={searchQuery}
                                                        filename="relatorio-os"
                                                        title="EXCEL"
                                                        totalCount={osTotalCount}
                                                    />
                                                </div>
                                            </div>
                                        </>
                                    );
                                })()}

                                {isOsAbertasOpen && (
                                    <>
                                        {stats.osSectorCounts && stats.osSectorCounts.length > 0 && (
                                            <div className="flex items-center gap-3 pb-3 min-w-0">
                                                <span className="text-[11px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest shrink-0">Setores</span>
                                                <div
                                                    className="flex gap-3 overflow-x-auto no-scrollbar px-1 py-1.5 cursor-grab active:cursor-grabbing touch-auto flex-1 min-w-0"
                                                    ref={osSectorScroll.ref}
                                                    onMouseDown={osSectorScroll.onMouseDown}
                                                    onTouchStart={osSectorScroll.onTouchStart}
                                                    onClickCapture={osSectorScroll.onClickCapture}
                                                >
                                                    {stats.osSectorCounts.map((item, idx) => {
                                                        const isSelected = osAssetTagId.includes(item.id);
                                                        return (
                                                            <div
                                                                key={idx}
                                                                onClick={() => {
                                                                    const newOsAssetTagId = isSelected
                                                                        ? osAssetTagId.filter((id) => id !== item.id)
                                                                        : [...osAssetTagId, item.id];
                                                                    // Só filtra o carrossel no cliente (displayedOpenOS); não recarrega a página.
                                                                    setOsAssetTagId(newOsAssetTagId);
                                                                }}
                                                                className={`backdrop-blur-sm p-2 px-3 rounded-[12px] border shadow-sm hover:shadow-md transition-all group shrink-0 w-auto min-w-[110px] max-w-[200px] cursor-pointer flex items-center justify-between gap-3
                                                        ${isSelected ? 'bg-primary/5 border-primary ring-2 ring-primary ring-offset-2 dark:ring-offset-slate-900' : 'bg-white dark:bg-slate-800/40 border-slate-100 dark:border-white/5'}
                                                    `}
                                                            >
                                                                <p className={`text-[10px] font-bold truncate flex-1 ${isSelected ? 'text-primary' : 'text-slate-500 dark:text-slate-400'}`} title={item.label}>
                                                                    {item.label}
                                                                </p>
                                                                <span className="text-[14px] leading-none font-black text-slate-900 dark:text-white shrink-0"><AnimatedValue memoryKey={`os-painel:3:${item.label}`} value={Number(item.count) || 0} format={formatCount} /></span>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        )}
                                    </>
                                )}
                            </section>

                            {isList && isOsAbertasOpen && displayedOpenOS.length > 0 && (
                                <OrdersList
                                    label="OS's abertas"
                                    record="OS"
                                    phase="open"
                                    orders={displayedOpenOS}
                                    currentUser={currentUser}
                                    onSelect={onSelectOrder}
                                    onSuccess={() => fetchData(false, true)}
                                    onEdit={onEdit}
                                />
                            )}
                            {!isList && isOsAbertasOpen && displayedOpenOS.length > 0 && (
                                <section className="py-0">
                                    <div
                                        className="flex gap-4 overflow-x-auto no-scrollbar pt-2 pb-[15px] px-1 -mx-1 cursor-grab active:cursor-grabbing touch-auto"
                                        ref={openOSCarouselScroll.ref}
                                        onMouseDown={openOSCarouselScroll.onMouseDown}
                                        onTouchStart={openOSCarouselScroll.onTouchStart}
                                        onClickCapture={openOSCarouselScroll.onClickCapture}
                                    >
                                        {displayedOpenOS.length > 0 ? (
                                            displayedOpenOS.map((os) => (
                                                <div key={os.id} className={`min-w-[352px] max-w-[352px] shrink-0 ${isV2 ? 'h-auto' : 'h-[420px]'}`} style={{ contentVisibility: 'auto', containIntrinsicSize: '0 420px' }}>
                                                    <OrderRequestCardListItem
                                                        order={os}
                                                        currentUser={currentUser}
                                                        onClick={() => onSelectOrder?.(os)}
                                                        onSuccess={() => fetchData(false, true)}
                                                        onEdit={onEdit}
                                                    />
                                                </div>
                                            ))
                                        ) : (
                                            <div className="w-full flex items-center justify-center py-10">
                                                <div className="flex flex-col items-center">
                                                    <span className="material-symbols-outlined text-4xl text-slate-300 mb-3">inventory_2</span>
                                                    <h3 className="font-black text-slate-200 text-lg mb-2">Nenhuma Ordem de Serviço encontrada</h3>
                                                    <p className="text-slate-400">Tente ajustar sua busca ou filtros.</p>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </section>
                            )}
                        </div>

                        {/* OS's Concluídas Section */}
                        <div className="mx-4 mb-4 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/50 dark:border-emerald-800/30 p-4">
                            <section className="py-0 mt-0">
                                <div className="flex items-center gap-2 mb-2 px-1">
                                    <h2 className="font-extrabold text-slate-900 dark:text-white text-lg shrink-0">OS's Concluídas</h2>
                                    <ChevronButton
                                        isOpen={isOsConcluidasOpen}
                                        onToggle={() => setIsOsConcluidasOpen(prev => { const next = !prev; localStorage.setItem('ordersSection_osConcluidasOpen', JSON.stringify(next)); return next; })}
                                        className="shrink-0 ml-auto"
                                    />
                                </div>
                                <div
                                    className="flex items-center gap-4 overflow-x-auto no-scrollbar pt-3 pb-3 px-1 -mx-1 cursor-grab active:cursor-grabbing touch-auto"
                                    ref={completedOSScroll.ref}
                                    onMouseDown={completedOSScroll.onMouseDown}
                                    onTouchStart={completedOSScroll.onTouchStart}
                                    onClickCapture={completedOSScroll.onClickCapture}
                                >
                                    {/* Temporal filter buttons */}
                                    <div className="flex gap-2 shrink-0">
                                        {([
                                            { value: 'today' as CompletedTemporalFilter, label: 'Hoje', icon: 'today', color: 'text-primary' },
                                            { value: 'yesterday' as CompletedTemporalFilter, label: 'Ontem', icon: 'history', color: 'text-primary' },
                                            { value: 'thisWeek' as CompletedTemporalFilter, label: 'Esta Semana', icon: 'date_range', color: 'text-primary' },
                                            { value: 'lastWeek' as CompletedTemporalFilter, label: 'Semana Passada', icon: 'date_range', color: 'text-primary' },
                                            { value: 'thisMonth' as CompletedTemporalFilter, label: 'Este Mês', icon: 'calendar_month', color: 'text-primary' },
                                            { value: 'lastMonth' as CompletedTemporalFilter, label: 'Mês Passado', icon: 'calendar_month', color: 'text-primary' },
                                        ]).map((opt) => (
                                            <div
                                                key={opt.value}
                                                onClick={() => {
                                                    setCompletedTemporalFilter(opt.value);
                                                    setIsOsConcluidasOpen(true);
                                                    localStorage.setItem('ordersSection_osConcluidasOpen', JSON.stringify(true));
                                                    fetchData(false, true, { ...appliedFilters });
                                                }}
                                                className={`backdrop-blur-sm p-2 px-3 rounded-[12px] border shadow-sm hover:shadow-md transition-all group shrink-0 w-max cursor-pointer flex items-center gap-2 relative
                                                ${completedTemporalFilter === opt.value
                                                        ? 'bg-primary/5 border-primary ring-2 ring-primary ring-offset-2 dark:ring-offset-slate-900'
                                                        : (opt.label === 'Hoje' && completedOSCounts[opt.value] > 0
                                                            ? 'bg-white dark:bg-slate-800/40 border-green-500'
                                                            : 'bg-white dark:bg-slate-800/40 border-slate-100 dark:border-white/5')
                                                    }
                                            `}
                                            >
                                                <span className={`material-symbols-outlined text-[16px] ${completedTemporalFilter === opt.value ? 'text-primary' : 'text-slate-400'} ${opt.color}`}>{opt.icon}</span>
                                                <p className={`text-[10px] font-bold ${completedTemporalFilter === opt.value ? 'text-primary' : 'text-slate-500 dark:text-slate-400'}`}>{opt.label}</p>
                                                <span className={`text-[14px] leading-none font-black ${completedTemporalFilter !== opt.value && opt.label === 'Hoje' && completedOSCounts[opt.value] > 0 ? 'text-green-500' : 'text-slate-900 dark:text-white'}`}>{completedOSCounts[opt.value]}</span>
                                                {opt.label === 'Hoje' && completedOSCounts[opt.value] > 0 && (
                                                    <span className="absolute -top-1 -right-1 flex h-3 w-3">
                                                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                                                        <span className="relative inline-flex rounded-full h-3 w-3 bg-green-500"></span>
                                                    </span>
                                                )}
                                            </div>
                                        ))}
                                    </div>

                                    <div className="flex items-center gap-2 shrink-0 ml-auto">
                                        <OrdersListPDFButton
                                            filters={completedOSEffectiveFilters}
                                            searchQuery={searchQuery}
                                            totalCount={completedOS.total}
                                            fetchData={(opts) => dataService.getCompletedOS({ ...opts, startDate: completedOSEffectiveFilters.startDate, endDate: completedOSEffectiveFilters.endDate })}
                                        />
                                        <ExcelExportButton
                                            filters={completedOSEffectiveFilters}
                                            searchQuery={searchQuery}
                                            filename="relatorio-os-concluidas"
                                            title="EXCEL"
                                            totalCount={completedOS.total}
                                            fetchData={(opts) => dataService.getCompletedOS({ ...opts, startDate: completedOSEffectiveFilters.startDate, endDate: completedOSEffectiveFilters.endDate })}
                                        />
                                    </div>
                                </div>

                                {isOsConcluidasOpen && (
                                    isList && completedOS.data.length > 0 ? (
                                        <OrdersList
                                            label="OS's concluídas"
                                            record="OS"
                                            phase="done"
                                            orders={completedOS.data}
                                            currentUser={currentUser}
                                            onSelect={onSelectOrder}
                                            onSuccess={() => loadCompletedOS()}
                                            onEdit={onEdit}
                                        />
                                    ) : completedOS.data.length > 0 ? (
                                        <div
                                            className="flex gap-4 overflow-x-auto no-scrollbar pt-2 pb-[15px] px-1 -mx-1 cursor-grab active:cursor-grabbing touch-auto"
                                            ref={completedOSCardsScroll.ref}
                                            onMouseDown={completedOSCardsScroll.onMouseDown}
                                            onTouchStart={completedOSCardsScroll.onTouchStart}
                                            onClickCapture={completedOSCardsScroll.onClickCapture}
                                        >
                                            {completedOS.data.map((os) => (
                                                <div key={os.id} className={`min-w-[352px] max-w-[352px] shrink-0 ${isV2 ? 'h-auto' : 'h-[420px]'}`} style={{ contentVisibility: 'auto', containIntrinsicSize: '0 420px' }}>
                                                    <OrderRequestCardListItem
                                                        order={os}
                                                        currentUser={currentUser}
                                                        onClick={() => onSelectOrder?.(os)}
                                                        onSuccess={() => loadCompletedOS()}
                                                        onEdit={onEdit}
                                                    />
                                                </div>
                                            ))}
                                        </div>
                                    ) : !isPendingCompleted ? (
                                        <div className="w-full flex items-center justify-center py-10">
                                            <div className="flex flex-col items-center">
                                                <span className="material-symbols-outlined text-4xl text-slate-300 mb-3">task_alt</span>
                                                <h3 className="font-black text-slate-200 text-lg mb-2">Nenhuma OS concluída neste período</h3>
                                                <p className="text-slate-400">Selecione outro período para visualizar resultados.</p>
                                            </div>
                                        </div>
                                    ) : null
                                )}
                            </section>
                        </div>

                            </>
                        )}

                    </div>

                </>
            )}

            {/* Floating Action Button + Busca — fixos à direita inferior */}
            {activeTab === 'OS' && (
                <div className="fixed bottom-[calc(var(--bottom-nav-h,calc(4.5rem+env(safe-area-inset-bottom,0px)))+1rem)] md:bottom-6 right-6 z-50 flex items-center gap-3">
                    {/* No estilo Novo a busca fica na lupa da linha de filtros. */}
                    {!isV2 && (
                    <form onSubmit={handleQuickSearch} className="relative group hidden md:flex items-center">
                        <input aria-label="Buscar SS/OS"
                            type="text"
                            value={quickSearchValue}
                            onChange={(e) => setQuickSearchValue(e.target.value)}
                            placeholder="Buscar SS/OS"
                            className="block w-40 lg:w-48 h-12 pl-3.5 pr-10 text-sm rounded-[12px] border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-sm outline-none transition-all"
                        />
                        <button
                            type="submit"
                            disabled={isSearchingQuickly || !quickSearchValue.trim()}
                            className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-slate-400 hover:text-primary transition-colors disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                            title="Pesquisar SS/OS"
                        >
                            <span className={`material-symbols-outlined text-[20px] ${isSearchingQuickly ? 'animate-spin' : ''}`}>
                                {isSearchingQuickly ? 'progress_activity' : 'search'}
                            </span>
                        </button>
                    </form>
                    )}

                    {canCreate('services_requests_create') && !isProviderMode && (
                        <button
                            onClick={() => onCreateServiceRequest?.()}
                            className="inline-flex items-center justify-center h-12 px-4 font-semibold rounded-lg transition-all focus:outline-none focus:ring-2 focus:ring-offset-2 bg-primary hover:bg-blue-600 text-white shadow-lg shadow-primary/20 active:scale-[0.98]"
                            title="Nova Solicitação de Serviço"
                        >
                            <span className="tracking-wide text-sm font-bold uppercase">Nova SS</span>
                        </button>
                    )}
                </div>
            )}

            {/* Modal: card da visita do líder ocupado */}
            <Modal
                isOpen={!!modalVisit}
                onClose={() => setModalVisit(null)}
                title="DETALHE DA VISITA"
                maxWidth="xl"
                noPadding
                draggable
            >
                {modalVisit && (
                    <div className="p-4">
                        <DashboardOrdersVisitsAdminListItem
                            visit={modalVisit}
                            teamMembers={modalVisitTeam}
                        />
                    </div>
                )}
            </Modal>
        </div>
    );
};
