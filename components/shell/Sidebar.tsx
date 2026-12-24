import React from 'react';
import { SigesLogo } from '../ui/SigesLogo';
import { usePermissions } from '../../contexts/PermissionsContext';
import { useUiVersion } from '../../contexts/UiVersionContext';

interface SidebarProps {
    onNavigate: (screen: string) => void;
    isAdminSuper?: boolean;
    isAdmin?: boolean;
    activeTab: 'ss' | 'dashboard' | 'orders' | 'units' | 'assets' | 'tools' | 'contracts' | 'companies' | 'profile' | 'settings' | 'dashboard-orders-admin' | 'visits' | 'maintenance-plans' | 'profile-permissions' | 'dashboard-units-assets-tags' | 'dashboard-units-power-electric' | 'dashboard-contracts-evaluations' | 'contracts-dashboard' | 'leader-ranking' | 'materials' | 'material-suppliers' | 'services-invoices' | 'manuals' | 'app-notices' | 'extra-workers' | 'rental-apportionment' | 'rental-contracts' | 'vehicles' | 'fuel-expense' | 'grant-dashboard' | 'team-shifts' | 'budgets-dashboard';
    isCollapsed?: boolean;
    onToggleCollapse?: () => void;
    currentUser?: any;
}

export const Sidebar: React.FC<SidebarProps> = ({
    onNavigate,
    isAdminSuper,
    isAdmin,
    activeTab,
    isCollapsed = false,
    onToggleCollapse,
    currentUser
}) => {
    const { canView, canSearch } = usePermissions();
    // Visual novo: mesma cor e mesma altura de linha do topo.
    const { isV2 } = useUiVersion();
    const chevronColor = isV2 ? 'text-on-hero' : 'text-slate-400';

    return (
        <div className={`
            hidden md:flex flex-col h-full transition-all duration-300 safe-area-top safe-area-bottom
            ${isV2 ? 'bg-hero text-on-hero' : 'bg-white dark:bg-card-dark border-r border-slate-100 dark:border-slate-800'}
            ${isCollapsed ? 'w-20' : 'w-64'}
        `}>
            {/* Header */}
            <div className={`flex items-center ${isV2 ? 'min-h-14 shrink-0 px-3' : 'px-4 py-2.5'} ${isCollapsed ? 'justify-center' : 'justify-between'}`}>
                {!isCollapsed && (
                    <h2 className={`animate-in fade-in duration-300 ${isV2 ? 'pl-2 text-title' : 'text-xl font-bold text-slate-900 dark:text-white'}`}>Menu</h2>
                )}

                {/* Toggle Button for Desktop */}
                <button
                    onClick={onToggleCollapse}
                    className={`flex items-center rounded-lg transition-colors ${isV2
                        ? 'min-h-11 px-1 cursor-pointer hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60'
                        : `gap-1 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800 ${isCollapsed ? 'justify-center flex-col' : ''}`}`}
                    title={isCollapsed ? "Expandir" : "Recolher"}
                >
                    {!isCollapsed && (
                        <span className={`material-symbols-outlined ${chevronColor}`}>
                            chevron_left
                        </span>
                    )}
                    {isV2 ? (
                        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white">
                            <SigesLogo className="h-9 w-9" />
                        </span>
                    ) : <SigesLogo className="w-14 h-14" />}
                    {isCollapsed && (
                        <span className={`material-symbols-outlined rotate-180 ${chevronColor}`}>
                            chevron_left
                        </span>
                    )}
                </button>
            </div>

            {/* Navigation Items */}
            <nav className={`flex-1 p-4 space-y-2 overflow-y-auto ${isCollapsed ? 'px-2' : 'p-4'}`}>
                <SidebarItem
                    icon="grid_view"
                    label="Meu Painel"
                    isActive={activeTab === 'dashboard'}
                    isCollapsed={isCollapsed}
                    onClick={() => { onNavigate('dashboard'); }}
                />
                {(isAdminSuper || 
                  canView('dashboard_services') || 
                  canView('dashboard_orders') || 
                  canView('dashboard_orders_visits') || 
                  canView('dashboard_units_assets_tags') || 
                  canView('dashboard_units_power_electric') ||
                  canView('dashboard_contracts_evaluations') ||
                  canView('dashboard_teams_shifts') ||
                  canView('dashboard_orders_budgets')) && (
                    <SidebarItem
                        icon="assignment_add"
                        label="Gestão"
                    isActive={activeTab === 'ss' || activeTab === 'orders' || activeTab === 'visits' || activeTab === 'dashboard-units-assets-tags' || activeTab === 'dashboard-units-power-electric' || activeTab === 'dashboard-contracts-evaluations' || activeTab === 'contracts-dashboard' || activeTab === 'leader-ranking' || activeTab === 'grant-dashboard' || activeTab === 'team-shifts' || (activeTab as string) === 'budgets-dashboard'}
                        isCollapsed={isCollapsed}
                        onClick={() => { 
                            // Navegar para a primeira aba permitida
                            if (canView('dashboard_services')) onNavigate('ss');
                            else if (canView('dashboard_orders')) onNavigate('orders');
                            else if (canView('dashboard_orders_visits')) onNavigate('visits');
                            else if (canView('dashboard_units_assets_tags')) onNavigate('dashboard-units-assets-tags');
                            else if (canView('dashboard_units_power_electric')) onNavigate('dashboard-units-power-electric');
                            else if (canView('dashboard_contracts_evaluations')) onNavigate('dashboard-contracts-evaluations');
                            else if (canView('dashboard_teams_shifts')) onNavigate('team-shifts');
                            else if (canView('orders_daily_schedule')) onNavigate('orders-daily-schedule');
                            else if (canView('dashboard_orders_budgets')) onNavigate('budgets-dashboard');
                            else onNavigate('grant-dashboard');
                        }}
                    />
                )}
                {(isAdminSuper || canView('units')) && (
                    <SidebarItem
                        icon="apartment"
                        label="Unidades"
                        isActive={activeTab === 'units'}
                        isCollapsed={isCollapsed}
                        onClick={() => { onNavigate('units-search'); }}
                    />
                )}
                {(isAdminSuper || canView('assets')) && (
                    <SidebarItem
                        icon="inventory_2"
                        label="Ativos"
                        isActive={activeTab === 'assets'}
                        isCollapsed={isCollapsed}
                        onClick={() => { onNavigate('assets'); }}
                    />
                )}
                {(isAdminSuper || canSearch('materials_search')) && (
                    <SidebarItem
                        icon="trolley"
                        label="Materiais"
                        isActive={activeTab === 'materials'}
                        isCollapsed={isCollapsed}
                        onClick={() => { onNavigate('materials-search'); }}
                    />
                )}
                {(isAdminSuper || canView('services_invoices')) && (
                    <SidebarItem
                        icon="receipt"
                        label="Serviços Terceiros"
                        isActive={activeTab === 'services-invoices'}
                        isCollapsed={isCollapsed}
                        onClick={() => { onNavigate('services-invoices'); }}
                    />
                )}
                {(isAdminSuper || canView('tools_create_edit_delete')) && (
                    <SidebarItem
                        icon="handyman"
                        label="Ferramentas"
                        isActive={activeTab === 'tools'}
                        isCollapsed={isCollapsed}
                        onClick={() => { onNavigate('tools'); }}
                    />
                )}
                {(isAdminSuper || canView('maintenance_plans')) && (
                    <SidebarItem
                        icon="checklist"
                        label="PMP"
                        isActive={activeTab === 'maintenance-plans'}
                        isCollapsed={isCollapsed}
                        onClick={() => { onNavigate('maintenance-plans'); }}
                    />
                )}
                {(isAdminSuper || canView('technicals_manuals_search')) && (
                    <SidebarItem
                        icon="menu_book"
                        label="Manuais"
                        isActive={activeTab === 'manuals'}
                        isCollapsed={isCollapsed}
                        onClick={() => { onNavigate('manuals'); }}
                    />
                )}
                {(isAdminSuper || (canView('app_notices') && canSearch('app_notices'))) && (
                    <SidebarItem
                        icon="notifications"
                        label="Avisos"
                        isActive={activeTab === 'app-notices'}
                        isCollapsed={isCollapsed}
                        onClick={() => { onNavigate('app-notices'); }}
                    />
                )}
                {(isAdminSuper || canView('notices_workers_extra')) && (
                    <SidebarItem
                        icon="groups"
                        label="MO Extra"
                        isActive={activeTab === 'extra-workers'}
                        isCollapsed={isCollapsed}
                        onClick={() => { onNavigate('extra-workers'); }}
                    />
                )}
                {(isAdminSuper || isAdmin || canView('settings')) && (
                    <SidebarItem
                        icon="settings"
                        label="Ajustes"
                        isActive={activeTab === 'profile-permissions' || activeTab === 'settings' || activeTab === 'companies'}
                        isCollapsed={isCollapsed}
                        onClick={() => { onNavigate('settings'); }}
                    />
                )}
            </nav>
        </div>
    );
};

interface SidebarItemProps {
    icon: string;
    label: string;
    isActive: boolean;
    isCollapsed?: boolean;
    onClick: () => void;
}

const SidebarItem: React.FC<SidebarItemProps> = ({ icon, label, isActive, isCollapsed, onClick }) => {
    const { isV2 } = useUiVersion();
    const activeStyle = isV2 ? 'bg-white text-hero' : 'bg-primary text-white shadow-lg shadow-primary/20';
    const idleStyle = isV2 ? 'text-on-hero hover:bg-white/10' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50';
    return (
        <button
            onClick={onClick}
            aria-current={isActive ? 'page' : undefined}
            title={isCollapsed ? label : undefined}
            className={`
                w-full flex items-center rounded-xl transition-all duration-200
                ${isCollapsed ? 'justify-center p-3' : 'p-3 gap-3'}
                ${isActive ? activeStyle : idleStyle}
                ${isV2 ? 'cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60' : ''}
            `}
        >
            <span className="material-symbols-outlined">{icon}</span>
            {!isCollapsed && (
                <span className="font-medium text-sm whitespace-nowrap animate-in fade-in slide-in-from-left-2 duration-300">
                    {label}
                </span>
            )}
        </button>
    );
};
