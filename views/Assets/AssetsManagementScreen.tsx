import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { User } from '../../types';
import type { Period, ReturnWindow } from '../../types/assetsManagement';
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
    const [tab, setTab] = useState<Tab>('overview');
    const [period, setPeriod] = useState<Period>(() => defaultPeriod(today));
    const [contractIds, setContractIds] = useState<string[]>([]);
    const [window, setWindow] = useState<ReturnWindow>(30);
    const [assetId, setAssetId] = useState<string | null>(null);
    const [breakdown, setBreakdown] = useState<OrdersBreakdownRequest | null>(null);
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
    const selectAsset = (id: string) => (rows.some(row => row.assetId === id) ? setAssetId(id) : onOpenAsset(id));
    const showOrders = (group: OrdersBreakdownRequest['group'], key: string | null, title: string) => setBreakdown({ group, key, title });
    const applyPeriod = () => {
        if (!editingPeriod) return;
        const start = editingPeriod.start || today;
        const end = editingPeriod.end || start;
        setPeriod(start <= end ? { start, end } : { start: end, end: start });
        setEditingPeriod(null);
    };

    return (
        <div className="p-4 space-y-4 pb-32 w-full">
            <TabsBar tabs={TABS} activeTab={tab} onTabChange={id => setTab(id as Tab)} />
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
                <FilterSelect label="CONTRATO" value={contractIds} options={() => contractOptions} onClick={() => setChoosingContract(true)} onClear={() => setContractIds([])} />
            </div>

            {isPending ? (
                <div className="py-16 flex justify-center"><Loading size="md" /></div>
            ) : isError ? (
                <div className="py-12 text-center text-sm text-slate-500 space-y-2">
                    <p>Não foi possível carregar a Gestão de Ativos.</p>
                    <button type="button" className="min-h-[44px] text-primary font-bold" onClick={() => refetch()}>Tentar de novo</button>
                </div>
            ) : tab === 'overview' ? (
                <OverviewTab data={data} period={period} window={window} today={today} onGoTo={setTab} onSelectAsset={selectAsset} />
            ) : tab === 'failures' ? (
                <FailuresTab data={data} period={period} window={window} today={today} onWindowChange={setWindow} onSelectAsset={selectAsset} onShowOrders={showOrders} />
            ) : (
                <CostsTab data={data} period={period} onShowOrders={showOrders} />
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
                    onConfirm={value => { setContractIds(value); setChoosingContract(false); }}
                />
            </Modal>
            <OrdersBreakdownModal request={breakdown} period={period} contractIds={contractIds} userId={currentUser?.id} onClose={() => setBreakdown(null)} onOpenOrder={onOpenOrder} />
            <AssetFailuresPanel row={selectedRow} onClose={() => setAssetId(null)} onOpenOrder={onOpenOrder} onOpenAsset={onOpenAsset} />
        </div>
    );
};
