import React from 'react';
import { SigesLogo } from '../ui/SigesLogo';
import { usePermissions } from '../../contexts/PermissionsContext';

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

    return (
        <div className={`
            hidden md:flex flex-col h-full bg-white dark:bg-card-dark border-r border-slate-100 dark:border-slate-800 transition-all duration-300 safe-area-top safe-area-bottom
            ${isCollapsed ? 'w-20' : 'w-64'}
        `}>
            {/* Header */}
            <div className={`px-4 py-2.5 flex items-center ${isCollapsed ? 'justify-center' : 'justify-between'}`}>
                {!isCollapsed && (
                    <h2 className="text-xl font-bold text-slate-900 dark:text-white animate-in fade-in duration-300">Menu</h2>
                )}

                {/* Toggle Button for Desktop */}
                <button
                    onClick={onToggleCollapse}
                    className={`flex items-center gap-1 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors ${isCollapsed ? 'justify-center flex-col' : ''}`}
                    title={isCollapsed ? "Expandir" : "Recolher"}
                >
                    {!isCollapsed && (
                        <span className="material-symbols-outlined text-slate-400">
                            chevron_left
                        </span>
                    )}
                    <SigesLogo className="w-14 h-14" />
                    {isCollapsed && (
                        <span className="material-symbols-outlined text-slate-400 rotate-180">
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
                  canView('dashboard_orders_budgets') ||
                  canView('dashboard_assets')) && (
                    <SidebarItem
                        icon="assignment_add"
                        label="Gestão"
                    isActive={activeTab === 'ss' || activeTab === 'orders' || activeTab === 'visits' || activeTab === 'dashboard-units-assets-tags' || activeTab === 'dashboard-units-power-electric' || activeTab === 'dashboard-contracts-evaluations' || activeTab === 'contracts-dashboard' || activeTab === 'leader-ranking' || activeTab === 'grant-dashboard' || activeTab === 'team-shifts' || (activeTab as string) === 'budgets-dashboard' || (activeTab as string) === 'assets-management'}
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
                            else if (canView('dashboard_assets')) onNavigate('assets-management');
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

const SidebarItem: React.FC<SidebarItemProps> = ({ icon, label, isActive, isCollapsed, onClick }) => (
    <button
        onClick={onClick}
        title={isCollapsed ? label : undefined}
        className={`
            w-full flex items-center rounded-xl transition-all duration-200
            ${isCollapsed ? 'justify-center p-3' : 'p-3 gap-3'}
            ${isActive
                ? 'bg-primary text-white shadow-lg shadow-primary/20'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'}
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
