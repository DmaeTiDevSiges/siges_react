import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { User } from '../../types';
import type { CostGroup, OrdersBreakdownGroup, OrdersBreakdownItem, Period, ReturnWindow } from '../../types/assetsManagement';
import { dataService } from '../../services/dataService';
import { usePermissions } from '../../contexts/PermissionsContext';
import { DateRangePicker, type DateRange } from '../../components/ui/DateRangePicker';
import { FilterSelect } from '../../components/ui/FilterSelect';
import { FilterSelectionContent } from '../../components/ui/FilterSelectionContent';
import { Loading } from '../../components/ui/Loading';
import { Modal } from '../../components/ui/Modal';
import { TabsBar } from '../../components/ui/TabsBar';
import { AssetFailuresPanel } from '../../components/assets/management/AssetFailuresPanel';
import { CostsTab } from '../../components/assets/management/CostsTab';
import { FailuresTab } from '../../components/assets/management/FailuresTab';
import { OpenAlertsModal } from '../../components/assets/management/OpenAlertsModal';
import { OrdersBreakdownModal, type OrdersBreakdownRequest } from '../../components/assets/management/OrdersBreakdownModal';
import { OverviewTab } from '../../components/assets/management/OverviewTab';
import { defaultPeriod, failureRows } from '../../utils/assetsManagement';
import { contractFilterOptions } from '../../utils/contractFilterOption';
import { formatDateInBrazil, getBrazilDateInputValue } from '../../utils/formatters';

/**
 * Gestão > Ativos: equipamentos que voltam a falhar, quanto custam e o que
 * precisa de atenção. Só leitura; permissão e escopo são conferidos no banco.
 */

type Tab = 'overview' | 'failures' | 'costs';
const TABS: { id: Tab; label: string }[] = [
    { id: 'overview', label: 'Visão geral' }, { id: 'failures', label: 'Falhas' }, { id: 'costs', label: 'Custos' },
];

/** O que se perde quando a OS ou a ficha substitui a tela. */
interface ViewState {
    tab: Tab;
    period: Period;
    contractIds: string[];
    window: ReturnWindow;
    costGroup: CostGroup;
    assetId: string | null;
    breakdown: OrdersBreakdownRequest | null;
    showingAlerts: boolean;
}

/** Guardado ao abrir uma OS ou ficha e usado uma vez, na volta, só pelo mesmo usuário. */
let savedView: { userId: string | undefined; view: ViewState } | null = null;

interface AssetsManagementScreenProps {
    currentUser: User | null;
    onOpenOrder: (orderId: string) => void;
    onOpenAsset: (assetId: string) => void;
}

export const AssetsManagementScreen: React.FC<AssetsManagementScreenProps> = props => {
    const { canView, loading } = usePermissions();
    if (loading) return <div className="py-16 flex justify-center"><Loading size="md" /></div>;
    if (!canView('dashboard_assets')) {
        return <p className="p-6 text-center text-sm text-slate-500">Seu perfil não tem permissão para ver a Gestão de Ativos.</p>;
    }
    return <AssetsManagement {...props} />;
};

const AssetsManagement: React.FC<AssetsManagementScreenProps> = ({ currentUser, onOpenOrder, onOpenAsset }) => {
    const today = getBrazilDateInputValue();
    const [view, setView] = useState<ViewState>(() => (savedView && savedView.userId === currentUser?.id ? savedView.view : {
        tab: 'overview', period: defaultPeriod(today), contractIds: [], window: 30, costGroup: 'asset', assetId: null, breakdown: null, showingAlerts: false,
    }));
    const { tab, period, contractIds, window, costGroup, assetId, breakdown, showingAlerts } = view;
    const patch = (changes: Partial<ViewState>) => setView(current => ({ ...current, ...changes }));
    useEffect(() => { savedView = null; }, []);
    const leaveTo = (navigate: (id: string) => void) => (id: string) => {
        savedView = { userId: currentUser?.id, view };
        navigate(id);
    };
    const openOrder = leaveTo(onOpenOrder);
    const openAsset = leaveTo(onOpenAsset);
    /** Calendário aberto, com o período em edição. */
    const [editingPeriod, setEditingPeriod] = useState<DateRange | null>(null);
    const [choosingContract, setChoosingContract] = useState(false);

    const { data, isPending, isError, refetch } = useQuery({
        queryKey: ['assets-management', currentUser?.id, period, contractIds],
        queryFn: () => dataService.getAssetsManagement(period, contractIds),
    });
    const isSuper = !!currentUser?.isAdminSuper;
    const { data: contracts = [] } = useQuery({
        queryKey: ['contracts-for-dashboard', currentUser?.id, isSuper],
        queryFn: () => dataService.getContractsForVisitsDashboard(String(currentUser!.id), isSuper),
        enabled: !!currentUser,
    });
    const contractOptions = useMemo(() => contractFilterOptions(contracts), [contracts]);
    const rows = useMemo(() => failureRows(data?.failures ?? [], period, window), [data, period, window]);
    const selectedRow = rows.find(row => row.assetId === assetId) ?? null;

    /** Sem falhas no período (só alerta) não há o que mostrar no painel: vai direto à ficha. */
    const selectAsset = (id: string) => (rows.some(row => row.assetId === id) ? patch({ assetId: id }) : openAsset(id));
    const showOrders = (group: OrdersBreakdownGroup, key: string | null, title: string) => patch({ breakdown: { group, key, title } });
    const showItems = (title: string, items: OrdersBreakdownItem[]) => patch({ breakdown: { title, items } });
    const applyPeriod = () => {
        if (!editingPeriod) return;
        const start = editingPeriod.start || today;
        const end = editingPeriod.end || start;
        patch({ period: start <= end ? { start, end } : { start: end, end: start } });
        setEditingPeriod(null);
    };

    return (
        <div className="p-4 space-y-4 pb-32 w-full">
            <TabsBar tabs={TABS} activeTab={tab} onTabChange={id => patch({ tab: id as Tab })} />
            <div className="flex flex-wrap items-center gap-3">
                <button
                    type="button"
                    onClick={() => setEditingPeriod({ start: period.start, end: period.end })}
                    aria-label="Período"
                    className="group flex items-center gap-3 bg-white dark:bg-slate-800 p-1.5 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-primary/50 transition-all shadow-sm"
                >
                    <span className="w-8 h-8 rounded-lg bg-slate-50 dark:bg-slate-700/50 shrink-0 flex items-center justify-center text-slate-400 group-hover:text-primary">
                        <span aria-hidden="true" className="material-symbols-outlined text-[20px]">calendar_month</span>
                    </span>
                    <span className="flex flex-col items-start">
                        <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider leading-none">Período</span>
                        <span className="text-[12px] font-black text-slate-700 dark:text-slate-200 tracking-tight tabular-nums">
                            {`${formatDateInBrazil(period.start, 'date')} - ${formatDateInBrazil(period.end, 'date')}`}
                        </span>
                    </span>
                </button>
                <FilterSelect label="CONTRATO" value={contractIds} options={() => contractOptions} onClick={() => setChoosingContract(true)} onClear={() => patch({ contractIds: [] })} />
            </div>

            {isPending ? (
                <div className="py-16 flex justify-center"><Loading size="md" /></div>
            ) : isError ? (
                <div className="py-12 text-center text-sm text-slate-500 space-y-2">
                    <p>Não foi possível carregar a Gestão de Ativos.</p>
                    <button type="button" className="min-h-[44px] text-primary font-bold" onClick={() => refetch()}>Tentar de novo</button>
                </div>
            ) : tab === 'overview' ? (
                <OverviewTab data={data} period={period} window={window} today={today} onGoTo={id => patch({ tab: id })} onSelectAsset={selectAsset} onShowAlerts={() => patch({ showingAlerts: true })} />
            ) : tab === 'failures' ? (
                <FailuresTab data={data} period={period} window={window} today={today} onWindowChange={days => patch({ window: days })} onSelectAsset={selectAsset} onShowOrders={showOrders} onShowItems={showItems} />
            ) : (
                <CostsTab data={data} group={costGroup} onGroupChange={group => patch({ costGroup: group })} onShowOrders={showOrders} onShowItems={showItems} />
            )}

            <Modal isOpen={!!editingPeriod} onClose={() => setEditingPeriod(null)} title="INFORMAR PERÍODO" maxWidth="sm" draggable>
                <div className="flex flex-col gap-4 px-2 pb-2 -mt-4">
                    {editingPeriod && <DateRangePicker value={editingPeriod} onChange={setEditingPeriod} />}
                    <button type="button" onClick={applyPeriod} className="w-full py-3 bg-primary text-white rounded-xl font-bold hover:bg-primary-dark transition-all text-sm flex items-center justify-center gap-2">
                        <span aria-hidden="true" className="material-symbols-outlined">check</span>
                        Aplicar Período
                    </button>
                </div>
            </Modal>
            <Modal isOpen={choosingContract} onClose={() => setChoosingContract(false)} title="Filtrar por CONTRATO" maxWidth="md" compact>
                <FilterSelectionContent
                    label="CONTRATO"
                    options={contractOptions}
                    initialValue={contractIds}
                    explicit
                    onConfirm={value => { patch({ contractIds: value }); setChoosingContract(false); }}
                />
            </Modal>
            <OrdersBreakdownModal request={breakdown} period={period} contractIds={contractIds} userId={currentUser?.id} onClose={() => patch({ breakdown: null })} onOpenOrder={openOrder} />
            <OpenAlertsModal isOpen={showingAlerts} alerts={data?.alerts ?? []} onClose={() => patch({ showingAlerts: false })} onOpenAsset={openAsset} />
            <AssetFailuresPanel row={selectedRow} onClose={() => patch({ assetId: null })} onOpenOrder={openOrder} onOpenAsset={openAsset} />
        </div>
    );
};
