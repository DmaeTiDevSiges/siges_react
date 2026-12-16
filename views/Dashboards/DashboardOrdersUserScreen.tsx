import React, { useState, useEffect, useMemo, useCallback, useContext } from 'react';
import { useVisitsTransportCost } from '../../hooks/useVisitsTransportCost';
import { NetworkContext } from '../../contexts/NetworkContext';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLiveInvalidation } from '../../hooks/useLiveInvalidation';
import { formatDateInBrazil } from '../../utils/formatters';

import { User, Order, OrderVisit } from '../../types';
import { UserServicesPanel } from '../../components/ui/UserServicesPanel';
import { UserVisitsPanel } from '../../components/ui/UserVisitsPanel';
import { dataService } from '../../services/dataService';
import { supabase } from '../../services/core/supabase';
import { OrderVisitCardListItem } from '../../components/ordersVisits/OrderVisitCardListItem';
import { getProcessingStatus } from '../../components/ordersVisits/OrderVisitProcessingButton';
import { OrderCardDetail } from '../../components/orderRequests/OrderRequestCardDetail';
import { Skeleton } from '../../components/ui/Skeleton';
import { TabsBar } from '../../components/ui/TabsBar';
import { AIContextualBar } from '../../components/ai/AIContextualBar';
import { formatCurrency, getBrazilDateInputValue } from '../../utils/formatters';
import { isVehicleRentalEnabled } from '../../features';
import { FuelExpenseScreen } from '../Vehicles/FuelExpenseScreen';
import type { VehicleMonthlyExpense } from '../../services/orders/vehicleRentalService';
import type { MyDayScheduleItem } from '../../services/orders/dailyScheduleService';
import { usePermissions } from '../../contexts/PermissionsContext';
import { useUiVersion } from '../../contexts/UiVersionContext';
import { registerBackHandler } from '../../utils/backButton';
import { SectionCard } from '../../components/ui/SectionCard';
import { HiddenValue } from '../../components/ui/HiddenValue';

type DashboardTab = 'services' | 'visits' | 'fuel';

type LeaderDashboardData = {
    orders: Order[];
    visits: OrderVisit[];
    openChatVisits: OrderVisit[];
    schedule: MyDayScheduleItem[];
    extraOrders: Order[];
    gamification: { position: number; positionChange?: number } | null;
};

// Referências estáveis: evitam recalcular os useMemo a cada render enquanto não há dados.
const EMPTY_ORDERS: Order[] = [];
const EMPTY_VISITS: OrderVisit[] = [];
const EMPTY_SCHEDULE: MyDayScheduleItem[] = [];
const EMPTY_FUEL: VehicleMonthlyExpense[] = [];

/** Posição da equipe no ranking do mês anterior (e variação sobre o período anterior), se a equipe é avaliável. */
const loadTeamGamification = async (user: User): Promise<LeaderDashboardData['gamification']> => {
    if (!(user.teamIsEvaluable && user.departmentId && user.teamId)) return null;
    const now = new Date();
    const prevMonth = now.getMonth() === 0 ? 12 : now.getMonth();
    const prevYear = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();

    const previousPeriod = new Date(prevYear, prevMonth - 2, 1);
    const previousPeriodYear = previousPeriod.getFullYear();
    const previousPeriodMonth = previousPeriod.getMonth() + 1;

    const [teamRanking, previousTeamRanking] = await Promise.all([
        dataService.getTeamRanking(user.departmentId, prevYear, prevMonth),
        dataService.getTeamRanking(user.departmentId, previousPeriodYear, previousPeriodMonth),
    ]);
    const myTeam = teamRanking.find(t => t.teamId === user.teamId);
    const previousMyTeam = previousTeamRanking.find(t => t.teamId === user.teamId);
    if (!myTeam) return null;
    return {
        position: myTeam.position,
        positionChange: previousMyTeam ? previousMyTeam.position - myTeam.position : undefined,
    };
};

const DashboardCardsSkeleton: React.FC<{ count: number }> = ({ count }) => (
    <div className="py-3" aria-hidden="true">
        <div className="overflow-hidden">
            <div className={`flex md:grid ${count === 3 ? 'md:grid-cols-4' : 'md:grid-cols-5'} gap-3 px-4 pb-2`}>
                {Array.from({ length: count }).map((_, index) => (
                    <div
                        key={index}
                        className="bg-white dark:bg-card-dark rounded-[16px] p-4 border-2 border-slate-200 dark:border-slate-700 shrink-0 w-[160px] md:w-full"
                    >
                        <Skeleton variant="text" width="70%" />
                        <div className="flex items-center justify-between mt-3">
                            <Skeleton variant="rectangular" width={48} height={48} />
                            <Skeleton variant="text" width={28} height={32} />
                        </div>
                    </div>
                ))}
            </div>
        </div>
    </div>
);

const DashboardListSkeleton: React.FC<{ count?: number }> = ({ count = 3 }) => (
    <div className="flex flex-col gap-3" aria-hidden="true">
        {Array.from({ length: count }).map((_, index) => (
            <div
                key={index}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-4"
            >
                <Skeleton variant="text" width="45%" />
                <Skeleton variant="text" width="75%" className="mt-2" />
                <Skeleton variant="text" width="30%" className="mt-2" />
            </div>
        ))}
    </div>
);

interface DashboardScreenProps {
    currentUser: User | null;
    onSelectOrder?: (order: Order) => void;
    onResumeVisit?: (visitId: string) => void;
    onSelectVisit?: (visit: OrderVisit) => void;
    onEdit?: (order: Order) => void;
    initialTab?: DashboardTab;
    onTabChange?: (tab: DashboardTab) => void;
    onNavigate?: (screen: string) => void;
    onGamificationChange?: (ranking: { position: number; positionChange?: number } | null) => void;
    /** Visual novo (v2): conteúdo no topo da home (ex.: atalhos), rola junto com os cards. */
    topSlot?: React.ReactNode;
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({ currentUser, onSelectOrder, onResumeVisit, onSelectVisit, onEdit, initialTab = 'services', onTabChange, onNavigate, onGamificationChange, topSlot }) => {
    const { canCreate, canView, loading: permissionsLoading } = usePermissions();
    const { isV2 } = useUiVersion();
    /** Visual novo: 'home' = cards resumidos; 'list' = listas atuais (abas). */
    const [v2View, setV2View] = useState<'home' | 'list'>('home');
    const fuelTabAvailable = isVehicleRentalEnabled() && canView('dashboard_vehicles_costs_periods');

    // Persistence keys
    const STORAGE_KEYS = {
        TAB: 'dashboard_active_tab',
        SERVICE: 'dashboard_selected_service',
        VISIT_STATUS: 'dashboard_selected_visit_status'
    };

    const [activeTab, setActiveTab] = useState<DashboardTab>(() => {
        const saved = localStorage.getItem(STORAGE_KEYS.TAB);
        return (saved === 'services' || saved === 'visits' || saved === 'fuel') ? saved as DashboardTab : initialTab;
    });

    const queryClient = useQueryClient();
    const userId = currentUser?.id;
    // Uma consulta só para o painel inteiro (OS, visitas, chats, programação do dia,
    // OS extras e ranking): se alguma falha, nada é atualizado — igual a antes.
    const dashboardKey = ['leaderDashboard', userId, currentUser?.teamId, currentUser?.departmentId, currentUser?.teamIsEvaluable];
    const { data: dashboard, isLoading } = useQuery({
        queryKey: dashboardKey,
        queryFn: async (): Promise<LeaderDashboardData> => {
            const id = userId!.toString();
            const [teamOrders, teamVisits, userChatVisits, daySchedule] = await Promise.all([
                dataService.getOrdersByLeader(id),
                dataService.getVisitsByLeader(id),
                dataService.getOpenChatVisitsForUser(id),
                // Data explícita: a chave do cache offline muda por dia (não mostra a programação de ontem).
                dataService.getMyDaySchedule(getBrazilDateInputValue()).catch((err) => {
                    console.error('Error fetching daily schedule:', err);
                    return [] as MyDayScheduleItem[];
                }),
            ]);
            // OS programada para a equipe mas com outro líder: busca à parte.
            const leaderOrderIds = new Set(teamOrders.map(o => o.id.toString()));
            const missingIds = daySchedule.map(i => i.orderId).filter(oid => !leaderOrderIds.has(oid));
            const extraOrders = missingIds.length > 0
                ? (await Promise.all(missingIds.map(oid => dataService.getOrderById(oid).catch(() => null))))
                    .filter((o): o is Order => !!o)
                : [];
            return {
                orders: teamOrders,
                visits: teamVisits,
                openChatVisits: userChatVisits,
                schedule: daySchedule,
                extraOrders,
                // Ranking é acessório: se falhar, OS e visitas aparecem e o ranking fica como estava.
                gamification: await loadTeamGamification(currentUser!).catch(err => {
                    console.error('Error fetching team ranking:', err);
                    return queryClient.getQueryData<LeaderDashboardData>(dashboardKey)?.gamification ?? null;
                }),
            };
        },
        enabled: !!userId,
    });
    const orders = dashboard?.orders ?? EMPTY_ORDERS;
    const visits = dashboard?.visits ?? EMPTY_VISITS;
    const openChatVisits = dashboard?.openChatVisits ?? EMPTY_VISITS;
    /** Programação diária de hoje da equipe (sequência) + OSs programadas que não são do líder. */
    const myDaySchedule = dashboard?.schedule ?? EMPTY_SCHEDULE;
    const scheduledExtraOrders = dashboard?.extraOrders ?? EMPTY_ORDERS;
    const teamGamification = dashboard?.gamification ?? null;

    // Abastecimentos do usuário: card "no mês" (mês atual) e aba "Abastecimentos" (mês escolhido).
    // Quando o mês escolhido é o atual, as duas consultas têm a mesma chave (uma busca só).
    const currentFuelMonth = getBrazilDateInputValue().slice(0, 7);
    const [fuelMonth, setFuelMonth] = useState<string>(currentFuelMonth);
    // Sem internet só o mês atual está no aparelho: o filtro fica travado nele (sem provider = online).
    const isOffline = useContext(NetworkContext)?.isConnected === false;
    useEffect(() => {
        if (isOffline) setFuelMonth(currentFuelMonth);
    }, [isOffline, currentFuelMonth]);
    const fuelQueryFor = (month: string) => ({
        queryKey: ['fuel', 'byUser', userId, month],
        queryFn: () => dataService.getFuelExpensesByUser(userId!.toString(), month),
        enabled: !!userId && fuelTabAvailable,
    });
    const { data: fuelCurrentExpenses = EMPTY_FUEL } = useQuery(fuelQueryFor(currentFuelMonth));
    const { data: fuelExpenses = EMPTY_FUEL, isLoading: fuelLoading, refetch: refetchFuel } = useQuery(fuelQueryFor(fuelMonth));
    const [showFuelForm, setShowFuelForm] = useState(false);

    const [selectedService, setSelectedService] = useState<string>(() => {
        return localStorage.getItem(STORAGE_KEYS.SERVICE) || 'autorizados';
    });

    const [selectedVisitStatus, setSelectedVisitStatus] = useState<string>(() => {
        return localStorage.getItem(STORAGE_KEYS.VISIT_STATUS) || 'rascunho';
    });

    // Sync internal state if initialTab changes (optional, but good for forcing)
    useEffect(() => {
        // Only override if explicitly provided as initialTab (non-default)
        if (initialTab !== 'services' && !localStorage.getItem(STORAGE_KEYS.TAB)) {
            setActiveTab(initialTab);
        }
    }, [initialTab]);

    useEffect(() => {
        onGamificationChange?.(teamGamification);
    }, [onGamificationChange, teamGamification]);

    const handleTabChange = (tab: DashboardTab) => {
        setActiveTab(tab);
        localStorage.setItem(STORAGE_KEYS.TAB, tab);
        onTabChange?.(tab);
    };

    useEffect(() => {
        if (!permissionsLoading && activeTab === 'fuel' && !fuelTabAvailable) {
            handleTabChange('visits');
        }
    }, [activeTab, permissionsLoading, fuelTabAvailable]);

    const handleServiceSelect = (service: string) => {
        setSelectedService(service);
        localStorage.setItem(STORAGE_KEYS.SERVICE, service);
    };

    const handleVisitStatusSelect = (status: string) => {
        setSelectedVisitStatus(status);
        localStorage.setItem(STORAGE_KEYS.VISIT_STATUS, status);
    };

    // Ao abrir a aba "Abastecimentos", confere se há lançamento novo.
    useEffect(() => {
        if (activeTab === 'fuel' && fuelTabAvailable) void refetchFuel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeTab, fuelTabAvailable]);

    /** Fecha o form inline (cancelar/sucesso) e atualiza a lista da aba. */
    const closeFuelForm = useCallback(() => {
        setShowFuelForm(false);
        void queryClient.invalidateQueries({ queryKey: ['fuel'] });
    }, [queryClient]);

    // Atualização em tempo real (OS/visitas) e evento global de refresh (ex.: notificação):
    // rebusca em silêncio, sem voltar ao esqueleto de carregamento.
    useLiveInvalidation({
        keys: [['leaderDashboard'], ['fuel']],
        subscribe: [dataService.subscribeToOrders, dataService.subscribeToVisits],
        event: 'refresh_dashboard',
        // Supabase RealtimeChannel NÃO tem .unsubscribe() — usar removeChannel()
        release: channel => { if (channel) supabase.removeChannel(channel as Parameters<typeof supabase.removeChannel>[0]); },
    });

    /** orderId → posição na sequência de hoje. */
    const scheduledPosition = useMemo(
        () => new Map(myDaySchedule.map(item => [item.orderId, item.position])),
        [myDaySchedule]
    );

    const scheduledOrders = useMemo(() => {
        const byId = new Map<string, Order>();
        [...orders, ...scheduledExtraOrders].forEach(o => byId.set(o.id.toString(), o));
        return myDaySchedule
            .map(item => byId.get(item.orderId))
            .filter((o): o is Order => !!o);
    }, [orders, scheduledExtraOrders, myDaySchedule]);

    // Grouping logic based on status IDs 3, 4 and 6
    const stats = useMemo(() => {
        return {
            programadas: scheduledOrders.length,
            autorizados: orders.filter(o => o.statusId === 3).length,
            agendadas: orders.filter(o => o.statusId === 4).length, // Using 4 for Agendadas per user request
            suspensos: orders.filter(o => o.statusId === 6).length,
        };
    }, [orders, scheduledOrders.length]);

    const filteredOrders = useMemo(() => {
        if (selectedService === 'programadas') return scheduledOrders;
        const statusMap: Record<string, number> = {
            'autorizados': 3,
            'agendadas': 4,
            'suspensos': 6
        };
        const targetStatus = statusMap[selectedService];
        return orders.filter(o => o.statusId === targetStatus);
    }, [orders, selectedService, scheduledOrders]);

    // Visits Logic
    const openChatList = useMemo(() => {
        const merged = new Map<string, OrderVisit>();
        visits
            .filter(v => v.chatStatus === 'open' && (v.hasOpenChat || Boolean(v.chatCreatedUserId)))
            .forEach(v => merged.set(v.id, v));
        openChatVisits
            .filter(v => v.chatStatus === 'open')
            .forEach(v => { if (!merged.has(v.id)) merged.set(v.id, v); });
        return Array.from(merged.values());
    }, [visits, openChatVisits]);

    const visitsStats = useMemo(() => {
        return {
            rascunho: visits.filter(v => v.ovProcessingId === 1).length,
            reportadas: visits.filter(v => v.ovProcessingId === 2).length,
            revisadas: visits.filter(v => v.ovProcessingId === 3).length,
            reprovadas: visits.filter(v => v.ovProcessingId === 4).length,
            chatPendentes: openChatList.length,
        };
    }, [visits, openChatList]);

    const filteredVisits = useMemo(() => {
        if (selectedVisitStatus === 'chats') {
            return openChatList;
        }
        const statusMap: Record<string, number> = {
            'rascunho': 1,
            'reportadas': 2,
            'revisadas': 3,
            'reprovadas': 4
        };
        const target = statusMap[selectedVisitStatus];
        return visits.filter(v => v.ovProcessingId === target);
    }, [visits, selectedVisitStatus, openChatList]);
    // Cartão com o transporte pelo custo/Km; abrir a visita usa a original
    const visitCards = useVisitsTransportCost(filteredVisits);

    // Robust check for visit in progress (aligns with Header and Profile logic)
    const isInProgress = (currentUser?.isOvInProgress as any) === true ||
        (currentUser?.isOvInProgress as any) === 1 ||
        (currentUser?.isOvInProgress as any) === 'true' ||
        (currentUser as any)?.is_ov_in_progress === true ||
        (currentUser as any)?.is_ov_in_progress === 1 ||
        (currentUser as any)?.is_ov_in_progress === 'true';

    // ── Visual novo (v2) ──
    const openV2List = useCallback((tab: DashboardTab, filter?: string) => {
        if (tab === 'services' && filter) handleServiceSelect(filter);
        if (tab === 'visits' && filter) handleVisitStatusSelect(filter);
        handleTabChange(tab);
        setV2View('list');
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // A consulta já vem filtrada pelo mês atual (fuso de São Paulo).
    const { fuelMonthTotal, fuelMonthCount } = useMemo(() => ({
        fuelMonthTotal: fuelCurrentExpenses.reduce((sum, f) => sum + (Number(f.value) || 0), 0),
        fuelMonthCount: fuelCurrentExpenses.length,
    }), [fuelCurrentExpenses]);

    // Busca por placa ou descrição (veículo ou lançamento), sem acento/caixa e sem o hífen da placa.
    const [fuelSearch, setFuelSearch] = useState('');
    const fuelVisible = useMemo(() => {
        const norm = (s?: string | null) => (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[\s-]+/g, '');
        const term = norm(fuelSearch);
        if (!term) return fuelExpenses;
        return fuelExpenses.filter(f => [f.vehiclePlates, f.vehicleDescription, f.description].some(v => norm(v).includes(term)));
    }, [fuelExpenses, fuelSearch]);
    const fuelSelectedTotal = useMemo(
        () => fuelVisible.reduce((sum, f) => sum + (Number(f.value) || 0), 0),
        [fuelVisible],
    );
    const shiftFuelMonth = (delta: number) => {
        const [y, m] = fuelMonth.split('-').map(Number);
        const d = new Date(y, m - 1 + delta, 1);
        const next = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        if (next <= currentFuelMonth) setFuelMonth(next);
    };
    const fuelMonthLabel = formatDateInBrazil(`${fuelMonth}-15T12:00:00`, 'date', 'pt-BR', { month: 'long', year: 'numeric' });

    // Botão "voltar" do Android: da lista volta aos cards (sem isso, sai do app).
    useEffect(() => {
        if (!isV2 || v2View !== 'list') return;
        return registerBackHandler(() => { setV2View('home'); });
    }, [isV2, v2View]);

    // Desligar a chave com a lista aberta não deve prender ninguém nela.
    useEffect(() => { if (!isV2) setV2View('home'); }, [isV2]);

    const panelView = (
        <div className="flex flex-col h-full animate-in fade-in slide-in-from-bottom-4 duration-500 bg-background-light dark:bg-background-dark safe-area-bottom pt-4">
            {/* Navigation Tabs */}
            <TabsBar
                tabs={[
                    { id: 'services', label: 'Serviços' },
                    { id: 'visits', label: 'Visitas' },
                    ...(fuelTabAvailable ? [{ id: 'fuel', label: 'Abastecimentos' }] : [])
                ]}
                activeTab={activeTab}
                onTabChange={(tab) => handleTabChange(tab as DashboardTab)}
                className="px-4"
            />

            {/* AI Suggestions - disabled */}
            <div className="px-4">
                {/* <AIContextualBar context={{ route: 'dashboard', entityType: 'dashboard' }} maxSuggestions={3} /> */}
            </div>

            {/* Content Area */}
            <div className="flex-1 overflow-hidden relative flex flex-col">
                {activeTab === 'services' ? (
                    <div className="flex flex-col h-full">
                        {isLoading ? (
                            <DashboardCardsSkeleton count={3} />
                        ) : (
                            <UserServicesPanel
                                programadasCount={stats.programadas}
                                autorizadosCount={stats.autorizados}
                                agendadasCount={stats.agendadas}
                                suspensosCount={stats.suspensos}
                                selectedService={selectedService}
                                onServiceSelect={handleServiceSelect}
                            />
                        )}

                        {/* Orders List */}
                        <div className="flex-1 px-4 pt-4 overflow-y-auto no-scrollbar">
                            {isLoading ? (
                                <div className="mb-4 px-1" aria-hidden="true">
                                    <Skeleton variant="text" width="45%" />
                                </div>
                            ) : (
                                <div className="flex items-center justify-between mb-4 px-1">
                                    <h2 className="font-bold text-slate-900 dark:text-white uppercase text-[10px] tracking-widest opacity-60">
                                        {selectedService === 'programadas' ? 'OS Programadas hoje · ordem de execução' :
                                            selectedService === 'autorizados' ? 'OS Autorizados' :
                                            selectedService === 'agendadas' ? 'OS Agendados' : 'OS Suspensos'}
                                    </h2>
                                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                                        {filteredOrders.length} {filteredOrders.length === 1 ? 'Registro' : 'Registros'}
                                    </span>
                                </div>
                            )}

                            {isLoading ? (
                                <div role="status" aria-label="Carregando serviços">
                                    <DashboardListSkeleton />
                                </div>
                            ) : filteredOrders.length > 0 ? (
                                <div className="flex flex-col gap-3">
                                    {filteredOrders.map(order => {
                                        const position = scheduledPosition.get(order.id.toString());
                                        return (
                                            <div key={order.id} className="flex flex-col gap-1">
                                                {position != null && (
                                                    <span
                                                        className="self-start flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[10px] font-black uppercase tracking-wider"
                                                        title="Programação diária de hoje — ordem de execução"
                                                    >
                                                        <span className="material-symbols-outlined text-[14px]">event_available</span>
                                                        Hoje · {position}º
                                                    </span>
                                                )}
                                                <OrderCardDetail
                                                    order={order}
                                                    currentUser={currentUser}
                                                    onClick={() => onSelectOrder?.(order)}
                                                    onSuccess={() => { void queryClient.invalidateQueries({ queryKey: ['leaderDashboard'] }); }}
                                                    onEdit={onEdit}
                                                />
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <div className="flex flex-col items-center justify-center py-16 text-center">
                                    <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800/50 rounded-full flex items-center justify-center mb-4 text-slate-300 dark:text-slate-600">
                                        <span className="material-symbols-outlined text-4xl">inventory_2</span>
                                    </div>
                                    <p className="text-slate-500 dark:text-slate-400 text-sm font-medium">Nenhuma OS encontrada nesta categoria.</p>
                                </div>
                            )}
                        </div>
                    </div>
                ) : activeTab === 'visits' ? (
                    <div className="flex flex-col h-full bg-background-light dark:bg-background-dark">
                        {/* A visita em andamento vem do usuário (já em memória): não espera a consulta do painel. */}
                        {isInProgress && (
                            <div className="px-4 pt-4 pb-2">
                                <div className="bg-red-500 rounded-[16px] p-4 shadow-lg shadow-red-500/20 text-white relative overflow-hidden group cursor-pointer" onClick={() => onResumeVisit?.(currentUser?.ovIdInProgress?.toString() || '')}>
                                    <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-full -mr-16 -mt-16 transition-transform group-hover:scale-110" />
                                    <div className="flex items-center justify-between relative z-10">
                                        <div className="flex items-center gap-3">
                                            <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center backdrop-blur-sm">
                                                <span className="material-symbols-outlined text-2xl">play_circle</span>
                                            </div>
                                            <div>
                                                <p className="text-[10px] font-black uppercase tracking-widest opacity-80">Em Andamento</p>
                                                <p className="font-bold text-lg leading-none">{currentUser?.ovIdInProgressMask || 'Visita Atual'}</p>
                                            </div>
                                        </div>
                                        <span className="material-symbols-outlined">chevron_right</span>
                                    </div>
                                </div>
                            </div>
                        )}

                        {isLoading && <DashboardCardsSkeleton count={5} />}

                        {!isLoading && (
                            <UserVisitsPanel
                                rascunhoCount={visitsStats.rascunho}
                                reportadasCount={visitsStats.reportadas}
                                revisadasCount={visitsStats.revisadas}
                                reprovadasCount={visitsStats.reprovadas}
                                chatPendentesCount={visitsStats.chatPendentes}
                                selectedStatus={selectedVisitStatus}
                                onStatusSelect={handleVisitStatusSelect}
                            />
                        )}

                        <div className="flex-1 px-4 pt-4 overflow-y-auto no-scrollbar">
                            {isLoading ? (
                                <div className="mb-4 px-1" aria-hidden="true">
                                    <Skeleton variant="text" width="45%" />
                                </div>
                            ) : (
                                <div className="flex items-center justify-between mb-4 px-1">
                                    <h2 className="font-bold text-slate-900 dark:text-white uppercase text-[10px] tracking-widest opacity-60">
                                        {selectedVisitStatus === 'chats' ? 'Chats Pendentes' :
                                            getProcessingStatus(
                                                selectedVisitStatus === 'rascunho' ? 1 :
                                                selectedVisitStatus === 'reportadas' ? 2 :
                                                selectedVisitStatus === 'revisadas' ? 3 :
                                                selectedVisitStatus === 'reprovadas' ? 4 : 1
                                            ).label} ({filteredVisits.length})
                                    </h2>
                                </div>
                            )}

                            {isLoading ? (
                                <div role="status" aria-label="Carregando visitas">
                                    <DashboardListSkeleton />
                                </div>
                            ) : filteredVisits.length > 0 ? (
                                <div className="flex flex-col gap-3 pb-4">
                                    {filteredVisits.map((visit, index) => (
                                        <OrderVisitCardListItem
                                            key={visit.id}
                                            visit={visitCards[index]}
                                            onClick={() => onSelectVisit?.(visit)}
                                        />
                                    ))}
                                </div>
                            ) : (
                                <div className="flex flex-col items-center justify-center py-16 text-center">
                                    <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800/50 rounded-full flex items-center justify-center mb-4 text-slate-300 dark:text-slate-600">
                                        <span className="material-symbols-outlined text-4xl">inventory_2</span>
                                    </div>
                                    <p className="text-slate-500 dark:text-slate-400 text-sm font-medium">Nenhuma visita nesta categoria.</p>
                                </div>
                            )}
                        </div>
                    </div>
                ) : activeTab === 'fuel' && fuelTabAvailable ? (
                    /* ── Aba Abastecimentos ── */
                    <div className="flex flex-col h-full bg-background-light dark:bg-background-dark">
                        {showFuelForm ? (
                            /* Form de abastecimento aberto dentro da aba (sem sair do Meu Painel) */
                            <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar">
                                <FuelExpenseScreen
                                    onNavigate={closeFuelForm}
                                    onSaved={closeFuelForm}
                                    currentUser={currentUser}
                                    companyId={currentUser?.companyId}
                                />
                            </div>
                        ) : (
                            <>
                                <div className="flex-1 px-4 pt-4 overflow-y-auto no-scrollbar pb-20">
                            {/* Filtro mensal */}
                            <div className="flex items-center justify-between gap-2 mb-3 h-[44px] bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-xl px-1 shadow-sm">
                                <button
                                    type="button"
                                    onClick={() => shiftFuelMonth(-1)}
                                    disabled={isOffline}
                                    className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none"
                                    title={isOffline ? 'Sem internet: só o mês atual' : 'Mês anterior'}
                                    aria-label="Mês anterior"
                                >
                                    <span className="material-symbols-outlined text-slate-400 text-lg">chevron_left</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setFuelMonth(currentFuelMonth)}
                                    disabled={fuelMonth === currentFuelMonth}
                                    className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white capitalize disabled:cursor-default"
                                    title={fuelMonth === currentFuelMonth ? 'Mês atual' : 'Voltar ao mês atual'}
                                >
                                    <span className="material-symbols-outlined text-primary text-lg">calendar_month</span>
                                    {fuelMonthLabel}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => shiftFuelMonth(1)}
                                    disabled={fuelMonth >= currentFuelMonth}
                                    className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none"
                                    title="Próximo mês"
                                    aria-label="Próximo mês"
                                >
                                    <span className="material-symbols-outlined text-slate-400 text-lg">chevron_right</span>
                                </button>
                            </div>

                            {/* Busca por placa ou descrição */}
                            <div className="relative mb-3">
                                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-[20px] pointer-events-none">search</span>
                                <input
                                    type="search"
                                    value={fuelSearch}
                                    onChange={e => setFuelSearch(e.target.value)}
                                    placeholder="Buscar por placa ou descrição"
                                    aria-label="Buscar abastecimento por placa ou descrição"
                                    className="w-full h-[44px] pl-10 pr-10 rounded-xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 shadow-sm text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-primary"
                                />
                                {fuelSearch && (
                                    <button
                                        type="button"
                                        onClick={() => setFuelSearch('')}
                                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-400 hover:text-slate-600"
                                        title="Limpar busca"
                                        aria-label="Limpar busca"
                                    >
                                        <span className="material-symbols-outlined text-[18px]">close</span>
                                    </button>
                                )}
                            </div>

                            <div className="flex items-center justify-between mb-4 px-1">
                                <h2 className="font-bold text-slate-900 dark:text-white uppercase text-[10px] tracking-widest opacity-60">
                                    Meus Abastecimentos
                                </h2>
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                                    {fuelVisible.length} {fuelVisible.length === 1 ? 'Registro' : 'Registros'}
                                    {fuelVisible.length > 0 && <> · <HiddenValue>{formatCurrency(fuelSelectedTotal)}</HiddenValue></>}
                                </span>
                            </div>

                            {fuelLoading ? (
                                <div role="status" aria-label="Carregando abastecimentos">
                                    <DashboardListSkeleton />
                                </div>
                            ) : fuelVisible.length > 0 ? (
                                <div className="flex flex-col gap-3 pb-4">
                                    {fuelVisible.map(item => (
                                        <div
                                            key={item.id}
                                            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-4"
                                        >
                                            <div className="flex items-start gap-3">
                                                <div className="w-10 h-10 rounded-xl bg-amber-500/10 flex items-center justify-center shrink-0">
                                                    <span className="material-symbols-outlined text-[20px] text-amber-500">
                                                        local_gas_station
                                                    </span>
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <p className="font-bold text-slate-900 dark:text-white truncate font-mono">
                                                            {item.vehiclePlates || '---'}
                                                        </p>
                                                        <p className="font-black text-sm text-slate-900 dark:text-white shrink-0">
                                                            {formatCurrency(item.value)}
                                                        </p>
                                                    </div>
                                                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                                        {item.vehicleDescription || item.description || 'Abastecimento'}
                                                    </p>
                                                    <div className="flex items-center gap-3 mt-1.5 text-[11px] text-slate-400 dark:text-slate-500">
                                                        <span className="flex items-center gap-0.5">
                                                            <span className="material-symbols-outlined text-[13px]">speed</span>
                                                            {item.odometer != null ? `${item.odometer.toLocaleString('pt-BR')} Km` : '---'}
                                                        </span>
                                                        <span className="flex items-center gap-0.5">
                                                            <span className="material-symbols-outlined text-[13px]">water_drop</span>
                                                            {item.fuelQuantity != null ? `${item.fuelQuantity.toLocaleString('pt-BR')} L` : '---'}
                                                        </span>
                                                        <span className="flex items-center gap-0.5">
                                                            <span className="material-symbols-outlined text-[13px]">calendar_month</span>
                                                            {item.createdAt ? formatDateInBrazil(item.createdAt, 'date', 'pt-BR') : '---'}
                                                        </span>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="flex flex-col items-center justify-center py-16 text-center">
                                    <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800/50 rounded-full flex items-center justify-center mb-4 text-slate-300 dark:text-slate-600">
                                        <span className="material-symbols-outlined text-4xl">local_gas_station</span>
                                    </div>
                                    <p className="text-slate-500 dark:text-slate-400 text-sm font-medium">
                                        {fuelSearch.trim()
                                            ? 'Nenhum abastecimento encontrado para a busca.'
                                            : fuelMonth === currentFuelMonth ? 'Nenhum abastecimento registrado neste mês.' : 'Nenhum abastecimento registrado em ' + fuelMonthLabel + '.'}
                                    </p>
                                </div>
                            )}
                                </div>

                                {/* FAB Novo Abastecimento */}
                                {canView('dashboard_vehicles_costs_periods') && (
                                    <button
                                        onClick={() => setShowFuelForm(true)}
                                        className="absolute bottom-6 right-4 h-14 w-14 bg-primary text-white rounded-full shadow-lg shadow-primary/30 flex items-center justify-center hover:bg-primary-dark transition-colors z-10"
                                        title="Novo Abastecimento"
                                    >
                                        <span className="material-symbols-outlined text-2xl">add</span>
                                    </button>
                                )}
                            </>
                        )}
                    </div>
                ) : null}
            </div>

        </div>
    );

    if (!isV2) return panelView;

    if (v2View === 'list') {
        return (
            <div className="flex flex-col h-full bg-bg">
                <div className="shrink-0 px-2 pt-2">
                    <button
                        type="button"
                        onClick={() => setV2View('home')}
                        className="h-10 pl-1 pr-3 inline-flex items-center gap-0.5 rounded-full text-label text-brand cursor-pointer hover:bg-brand-soft transition-colors"
                    >
                        <span className="material-symbols-outlined text-[22px]">chevron_left</span>
                        Início
                    </button>
                </div>
                <div className="flex-1 min-h-0">{panelView}</div>
            </div>
        );
    }

    return (
        <V2Home
            topSlot={topSlot}
            isLoading={isLoading}
            isInProgress={isInProgress}
            inProgressLabel={currentUser?.ovIdInProgressMask}
            onResumeVisit={() => onResumeVisit?.(currentUser?.ovIdInProgress?.toString() || '')}
            stats={stats}
            visitsStats={visitsStats}
            nextScheduled={scheduledOrders[0]}
            fuelTabAvailable={fuelTabAvailable}
            fuelMonthTotal={fuelMonthTotal}
            fuelMonthCount={fuelMonthCount}
            openList={openV2List}
        />
    );
};

/* ─────────────────────────── Visual novo (v2) ─────────────────────────── */

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

interface V2HomeProps {
    topSlot?: React.ReactNode;
    isLoading: boolean;
    isInProgress: boolean;
    inProgressLabel?: string;
    onResumeVisit: () => void;
    stats: { programadas: number; autorizados: number; agendadas: number; suspensos: number };
    visitsStats: { rascunho: number; reportadas: number; revisadas: number; reprovadas: number; chatPendentes: number };
    nextScheduled?: Order;
    fuelTabAvailable: boolean;
    fuelMonthTotal: number;
    fuelMonthCount: number;
    openList: (tab: DashboardTab, filter?: string) => void;
}

const V2Home: React.FC<V2HomeProps> = ({
    topSlot, isLoading, isInProgress, inProgressLabel, onResumeVisit, stats, visitsStats,
    nextScheduled, fuelTabAvailable, fuelMonthTotal, fuelMonthCount, openList,
}) => {
    const nextLabel = nextScheduled
        ? [nextScheduled.orderMask, nextScheduled.unitName || nextScheduled.unitDescription].filter(Boolean).join(' · ')
        : null;

    return (
        <div className="h-full overflow-y-auto no-scrollbar bg-bg safe-area-bottom">
            {topSlot}

            <div className="flex flex-col gap-3 px-4 pt-3 pb-6">
                {isLoading ? (
                    Array.from({ length: 3 }).map((_, i) => (
                        <div key={i} className="rounded-card bg-surface p-5" aria-hidden="true">
                            <Skeleton variant="text" width="40%" />
                            <Skeleton variant="text" width="25%" height={28} className="mt-3" />
                            <Skeleton variant="text" width="60%" className="mt-2" />
                        </div>
                    ))
                ) : (
                    <>
                        {isInProgress && (
                            <SectionCard
                                highlight
                                icon="play_circle"
                                title="Visita em andamento"
                                value={inProgressLabel || 'Visita atual'}
                                action={{ label: 'Retomar visita', onClick: onResumeVisit }}
                                onClick={onResumeVisit}
                            />
                        )}

                        <SectionCard
                            icon="event_available"
                            title="Hoje"
                            value={stats.programadas > 0 ? plural(stats.programadas, 'OS programada', 'OS programadas') : 'Nada programado'}
                            description={nextLabel ? `Próxima: ${nextLabel}` : 'Sem programação diária para sua equipe hoje'}
                            onClick={() => openList('services', 'programadas')}
                        />

                        <SectionCard
                            icon="assignment"
                            title="Serviços"
                            value={plural(stats.autorizados, 'autorizado', 'autorizados')}
                            description={`${plural(stats.agendadas, 'agendado', 'agendados')} · ${plural(stats.suspensos, 'suspenso', 'suspensos')}`}
                            onClick={() => openList('services', 'autorizados')}
                        />

                        <SectionCard
                            icon="engineering"
                            title="Visitas"
                            value={plural(visitsStats.rascunho, 'em rascunho', 'em rascunho')}
                            description={`${plural(visitsStats.reportadas, 'reportada', 'reportadas')} · ${plural(visitsStats.reprovadas, 'reprovada', 'reprovadas')}`}
                            onClick={() => openList('visits', 'rascunho')}
                        >
                            {visitsStats.chatPendentes > 0 && (
                                <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); openList('visits', 'chats'); }}
                                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-warning-soft text-warning text-label cursor-pointer"
                                >
                                    <span className="material-symbols-outlined text-[18px]">chat</span>
                                    {plural(visitsStats.chatPendentes, 'chat pendente', 'chats pendentes')}
                                </button>
                            )}
                        </SectionCard>

                        {fuelTabAvailable && (
                            <SectionCard
                                icon="local_gas_station"
                                title="Abastecimentos no mês"
                                value={<HiddenValue>{formatCurrency(fuelMonthTotal)}</HiddenValue>}
                                description={plural(fuelMonthCount, 'registro', 'registros')}
                                onClick={() => openList('fuel')}
                            />
                        )}
                    </>
                )}
            </div>
        </div>
    );
};
