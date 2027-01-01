import React, { useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { AlertItems, AlertLoading, AlertRow, BlockError, type CentralTone } from '../../components/dashboards/central/CentralAlerts';
import { CentralToday } from '../../components/dashboards/central/CentralToday';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { Card } from '../../components/ui/Card';
import { CountFilterChip } from '../../components/ui/CountFilterChip';
import { Loading } from '../../components/ui/Loading';
import { usePermissions } from '../../contexts/PermissionsContext';
import { useLiveInvalidation } from '../../hooks/useLiveInvalidation';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { dataService } from '../../services/dataService';
import type { User } from '../../types';
import {
    OVERDUE_DAYS, budgetsBlock, centralTitle, materialsBlock, overdueBlock, unavailableBlock, visitsBlock,
    type CentralBlock, type CentralItem,
} from '../../utils/managementCentral';

/**
 * Gestão > Central: o que precisa da atenção do gestor agora. Só leitura.
 * Regras e fases: docs/PLANO_CENTRAL_GESTAO.md.
 */

interface ManagementCentralScreenProps {
    currentUser: User | null;
    /** `tab`: aba do detalhe da OS a abrir. */
    onOpenOrder: (orderId: string, tab?: 'Orçamentos') => void;
    onOpenVisit: (visitId: string) => void;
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
    panel: { id: string; label: string };
    load: (user: CentralUser) => Promise<CentralBlock>;
}

/** Na ordem de exibição: o que está parado ou atrasado vem antes do que espera decisão. */
const ALERTS: AlertDefinition[] = [
    {
        id: 'assets', area: 'Ativos', permission: 'dashboard_units_assets_tags', title: 'Ativos indisponíveis', icon: 'power_off', tone: 'danger',
        panel: { id: 'units', label: 'Disponibilidade' }, load: () => dataService.getCentralUnavailableAssets().then(unavailableBlock),
    },
    {
        id: 'orders', area: 'Serviços', permission: 'dashboard_orders', title: 'OS atrasadas', icon: 'assignment_late', tone: 'danger',
        panel: { id: 'orders', label: "OS's" }, load: () => dataService.getCentralOverdueOrders(OVERDUE_DAYS).then(overdueBlock),
    },
    {
        id: 'visits', area: 'Serviços', permission: 'dashboard_orders_visits', title: 'Visitas aguardando aprovação', icon: 'fact_check', tone: 'warning',
        panel: { id: 'visits', label: 'Visitas' }, load: user => dataService.getCentralVisitsToApprove(user).then(rows => visitsBlock(rows)),
    },
    {
        id: 'materials', area: 'Materiais', permission: 'dashboard_materials', title: 'Materiais no mínimo ou abaixo', icon: 'trolley', tone: 'warning',
        panel: { id: 'materials', label: 'Materiais' }, load: () => dataService.getCentralMaterialsBelowMin().then(materialsBlock),
    },
    {
        id: 'budgets', area: 'Contratos', permission: 'dashboard_orders_budgets', title: 'Orçamentos aguardando decisão', icon: 'request_quote', tone: 'warning',
        panel: { id: 'budgets', label: 'Orçamentos' }, load: user => dataService.getCentralBudgetsWaiting(user).then(rows => budgetsBlock(rows)),
    },
];

const REFRESH_MS = 5 * 60_000;
const KEYS = [['management-central']];

export const ManagementCentralScreen: React.FC<ManagementCentralScreenProps> = props => {
    const { canView, loading } = usePermissions();
    if (loading || !props.currentUser) return <div className="flex justify-center py-16"><Loading size="md" /></div>;
    if (!canView('dashboard_central')) {
        return <p className="p-6 text-center text-label text-fg-muted">Seu perfil não tem permissão para ver a Central.</p>;
    }
    return <Central {...props} currentUser={props.currentUser} />;
};

const Central: React.FC<ManagementCentralScreenProps & { currentUser: User }> = ({ currentUser, onOpenOrder, onOpenVisit, onOpenPanel }) => {
    const { canView } = usePermissions();
    const isWide = useMediaQuery('(min-width: 1024px)');
    const [area, setArea] = useState<Area | null>(null);
    const [selectedId, setSelectedId] = useState<string | null>(null);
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
    const loading = alerts.some(a => a.query.isPending);
    const failed = alerts.some(a => a.query.isError);
    const areas = [...new Set(definitions.map(a => a.area))];

    const shown = alerts.filter(a => (!area || a.area === area) && (!a.block || a.block.total > 0));
    const withItems = shown.flatMap(a => (a.block ? [{ ...a, block: a.block }] : []));
    const chosen = withItems.find(a => a.id === selectedId);
    /** No computador sempre há um alerta aberto ao lado; no celular, só o tocado. */
    const open = chosen ?? (isWide ? withItems[0] : undefined);
    const notes = alerts.flatMap(a => ((!area || a.area === area) && a.block?.note ? [a.block.note] : []));

    const openItem = (item: CentralItem) => {
        if (item.visitId) onOpenVisit(item.visitId);
        else if (item.orderId) onOpenOrder(item.orderId, open?.id === 'budgets' ? 'Orçamentos' : undefined);
    };
    const items = open && (
        <AlertItems block={open.block} tone={open.tone} panelLabel={open.panel.label} onOpenItem={openItem} onOpenPanel={() => onOpenPanel(open.panel.id)} />
    );

    return (
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 p-4 pb-32">
            {definitions.length > 0 && (
                <>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <h2 aria-live="polite" className="text-title text-fg">{centralTitle({ total, loading, failed })}</h2>
                        {areas.length > 1 && total > 0 && (
                            <div role="group" aria-label="Filtrar alertas por área" className="no-scrollbar -mx-4 flex max-w-[calc(100%+2rem)] gap-3 overflow-x-auto px-4 py-2">
                                <CountFilterChip label="Tudo" count={total} isSelected={!area} onClick={() => setArea(null)} memoryKey="central-all" />
                                {areas.map(name => (
                                    <CountFilterChip
                                        key={name}
                                        label={name}
                                        count={totalOf(alerts.filter(a => a.area === name))}
                                        isSelected={area === name}
                                        onClick={() => setArea(name)}
                                        memoryKey={`central-${name}`}
                                    />
                                ))}
                            </div>
                        )}
                    </div>

                    {shown.length > 0 ? (
                        <section aria-label="Precisa de você" className="grid items-start gap-4 lg:grid-cols-2">
                            <Card className="flex flex-col gap-1 p-2!">
                                {shown.map(a => a.query.isError
                                    ? <BlockError key={a.id} title={a.title} onRetry={() => { void a.query.refetch(); }} retrying={a.query.isFetching} />
                                    : a.block
                                        ? <AlertRow key={a.id} title={a.title} icon={a.icon} tone={a.tone} block={a.block} selected={open?.id === a.id} onSelect={() => setSelectedId(a.id)} />
                                        : <AlertLoading key={a.id} title={a.title} />)}
                            </Card>
                            {isWide && open && (
                                <Card className="p-5!">
                                    <h3 className="pb-2 text-headline text-fg">{open.title}</h3>
                                    {items}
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

            {definitions.length === 0 && !canView('orders_daily_schedule') && (
                <p className="p-6 text-center text-label text-fg-muted">Seu perfil ainda não tem acesso aos painéis que alimentam a Central.</p>
            )}

            {!isWide && (
                <BottomSheet
                    isOpen={!!open}
                    onClose={() => setSelectedId(null)}
                    height="auto"
                    compact
                    ariaLabel={open?.title}
                    title={<h3 className="text-headline text-fg">{open?.title}</h3>}
                >
                    <div className="bg-bg px-5 pb-6">{items}</div>
                </BottomSheet>
            )}
        </div>
    );
};
