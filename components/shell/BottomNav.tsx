import React, { useRef } from 'react';
import { useBottomNavHeight } from './useBottomNavHeight';

import { usePermissions } from '../../contexts/PermissionsContext';
import { useSuppliersMenu } from './useSuppliersMenu';

interface BottomNavProps {
  activeTab: 'ss' | 'dashboard' | 'orders' | 'units' | 'assets' | 'contracts' | 'companies' | 'profile' | 'settings' | 'dashboard-orders-admin' | 'visits' | 'maintenance-plans' | 'profile-permissions' | 'dashboard-units-assets-tags' | 'dashboard-units-power-electric' | 'dashboard-contracts-evaluations' | 'contracts-dashboard' | 'leader-ranking' | 'tools' | 'materials' | 'material-suppliers' | 'services-invoices' | 'manuals' | 'app-notices' | 'extra-workers' | 'grant-dashboard' | 'team-shifts' | 'budgets-dashboard';
  setActiveTab: (tab: any) => void;
  isAdminSuper?: boolean;
  isAdmin?: boolean;
  currentUser?: any;
}

export const BottomNav: React.FC<BottomNavProps> = ({ activeTab, setActiveTab, isAdminSuper, isAdmin, currentUser }) => {
  const { canView, canSearch, permissions } = usePermissions();

  // Definir visibilidade para cada aba
  const showDashboard = true; 
  const showGestao = isAdminSuper || 
                    canView('dashboard_services') || 
                    canView('dashboard_orders') || 
                    canView('dashboard_orders_visits') || 
                    canView('dashboard_units_assets_tags') || 
                    canView('dashboard_units_power_electric') ||
                    canView('dashboard_contracts_evaluations') ||
                    canView('dashboard_teams_shifts') ||
                    canView('dashboard_orders_budgets') ||
                    canView('dashboard_assets');
  const showUnitsSearch = canSearch('units'); 
  const showAssetsSearch = canSearch('assets');
  const showSettings = isAdminSuper || isAdmin;
  const showTools = isAdminSuper || canView('tools_create_edit_delete');
  const showMaterials = isAdminSuper || canSearch('materials_search');
  const showSuppliers = useSuppliersMenu();
  const showServicesInvoices = isAdminSuper || canView('services_invoices');
  const showMaintenancePlans = isAdminSuper || canView('maintenance_plans');
  const showManuals = isAdminSuper || canView('technicals_manuals_search');
  const showNotices = isAdminSuper || (canView('app_notices') && canSearch('app_notices'));

  const showExtraWorkers = isAdminSuper || canView('notices_workers_extra');

  // Altura real (com a área segura) → --bottom-nav-h, usada pelo conteúdo e flutuantes.
  const navRef = useRef<HTMLDivElement>(null);
  useBottomNavHeight(navRef);

  return (
    <div
      ref={navRef}
      className="shrink-0 w-full bg-surface-light dark:bg-card-dark border-t border-slate-200 dark:border-slate-800 pt-2 flex flex-row items-center overflow-x-auto no-scrollbar rounded-t-[12px]"
      style={{
        paddingBottom: 'calc(0.5rem + env(safe-area-inset-bottom, 0px))',
        // Celular deitado: botões das pontas fora do entalhe da câmera.
        paddingLeft: 'calc(0.5rem + env(safe-area-inset-left, 0px))',
        paddingRight: 'calc(0.5rem + env(safe-area-inset-right, 0px))',
      }}
    >

      {showDashboard && (
        <button
          onClick={() => setActiveTab('dashboard')}
          className={`flex-1 flex flex-col items-center justify-center p-2 gap-1 transition-colors ${activeTab === 'dashboard' ? 'text-primary' : 'text-slate-500 dark:text-slate-400'}`}
        >
          <span className="material-symbols-outlined" style={{ fontVariationSettings: activeTab === 'dashboard' ? '"FILL" 1' : '' }}>
            grid_view
          </span>
          <span className="text-[10px] font-bold uppercase tracking-widest">Meu Painel</span>
        </button>
      )}

      {showGestao && (
        <button
          onClick={() => {
            if (canView('dashboard_services')) setActiveTab('ss');
            else if (canView('dashboard_orders')) setActiveTab('orders');
            else if (canView('dashboard_orders_visits')) setActiveTab('visits');
            else if (canView('dashboard_units_assets_tags')) setActiveTab('dashboard-units-assets-tags');
            else if (canView('dashboard_units_power_electric')) setActiveTab('dashboard-units-power-electric');
            else if (canView('dashboard_contracts_evaluations')) setActiveTab('dashboard-contracts-evaluations');
            else if (canView('dashboard_teams_shifts')) setActiveTab('team-shifts');
            else if (canView('orders_daily_schedule')) setActiveTab('orders-daily-schedule' as any);
            else if (canView('dashboard_orders_budgets')) setActiveTab('budgets-dashboard' as any);
            else if (canView('dashboard_assets')) setActiveTab('assets-management' as any);
          }}
          className={`flex-1 flex flex-col items-center justify-center p-2 gap-1 transition-colors ${activeTab === 'ss' || activeTab === 'orders' || activeTab === 'visits' || activeTab === 'dashboard-units-assets-tags' || activeTab === 'dashboard-units-power-electric' || activeTab === 'dashboard-contracts-evaluations' || activeTab === 'contracts-dashboard' || activeTab === 'leader-ranking' || (activeTab as string) === 'budgets-dashboard' || (activeTab as string) === 'assets-management' || activeTab === 'grant-dashboard' || activeTab === 'team-shifts' ? 'text-primary' : 'text-slate-500 dark:text-slate-400'}`}
        >
          <span className="material-symbols-outlined" style={{ fontVariationSettings: (activeTab === 'ss' || activeTab === 'orders' || activeTab === 'visits' || activeTab === 'dashboard-units-assets-tags' || activeTab === 'dashboard-units-power-electric' || activeTab === 'dashboard-contracts-evaluations' || activeTab === 'contracts-dashboard' || activeTab === 'leader-ranking' || (activeTab as string) === 'budgets-dashboard' || (activeTab as string) === 'assets-management' || activeTab === 'grant-dashboard' || activeTab === 'team-shifts') ? '"FILL" 1' : '' }}>
            assignment
          </span>
          <span className="text-[10px] font-bold uppercase tracking-widest text-center truncate w-full">Gestão</span>
        </button>
      )}

      {showUnitsSearch && (
        <button
          onClick={() => setActiveTab('units')}
          className={`flex-1 flex flex-col items-center justify-center p-2 gap-1 transition-colors ${activeTab === 'units' ? 'text-primary' : 'text-slate-500 dark:text-slate-400'}`}
        >
          <span className="material-symbols-outlined" style={{ fontVariationSettings: activeTab === 'units' ? '"FILL" 1' : '' }}>
            apartment
          </span>
          <span className="text-[10px] font-bold uppercase tracking-widest">Unidades</span>
        </button>
      )}

      {showAssetsSearch && (
        <button
          onClick={() => setActiveTab('assets')}
          className={`flex-1 flex flex-col items-center justify-center p-2 gap-1 transition-colors ${activeTab === 'assets' ? 'text-primary' : 'text-slate-500 dark:text-slate-400'}`}
        >
          <span className="material-symbols-outlined" style={{ fontVariationSettings: activeTab === 'assets' ? '"FILL" 1' : '' }}>
            inventory_2
          </span>
          <span className="text-[10px] font-bold uppercase tracking-widest">Ativos</span>
        </button>
      )}

      {showMaterials && (
        <button
          onClick={() => setActiveTab('materials')}
          className={`flex-1 flex flex-col items-center justify-center p-2 gap-1 transition-colors ${activeTab === 'materials' ? 'text-primary' : 'text-slate-500 dark:text-slate-400'}`}
        >
          <span className="material-symbols-outlined" style={{ fontVariationSettings: activeTab === 'materials' ? '"FILL" 1' : '' }}>
            trolley
          </span>
          <span className="text-[10px] font-bold uppercase tracking-widest">Materiais</span>
        </button>
      )}

      {showSuppliers && (
        <button
          onClick={() => setActiveTab('material-suppliers')}
          className={`flex-1 flex flex-col items-center justify-center p-2 gap-1 transition-colors ${activeTab === 'material-suppliers' ? 'text-primary' : 'text-slate-500 dark:text-slate-400'}`}
        >
          <span className="material-symbols-outlined" aria-hidden="true" style={{ fontVariationSettings: activeTab === 'material-suppliers' ? '"FILL" 1' : '' }}>
            local_shipping
          </span>
          <span className="text-[10px] font-bold uppercase tracking-widest">Fornecedores</span>
        </button>
      )}

      {showServicesInvoices && (
        <button
          onClick={() => setActiveTab('services-invoices')}
          className={`flex-1 flex flex-col items-center justify-center p-2 gap-1 transition-colors ${activeTab === 'services-invoices' ? 'text-primary' : 'text-slate-500 dark:text-slate-400'}`}
        >
          <span className="material-symbols-outlined" aria-hidden="true" style={{ fontVariationSettings: activeTab === 'services-invoices' ? '"FILL" 1' : '' }}>
            receipt
          </span>
          <span className="text-[10px] font-bold uppercase tracking-widest">NFs serviço</span>
        </button>
      )}

      {showMaintenancePlans && (
        <button
          onClick={() => setActiveTab('maintenance-plans')}
          className={`flex-1 flex flex-col items-center justify-center p-2 gap-1 transition-colors ${activeTab === 'maintenance-plans' ? 'text-primary' : 'text-slate-500 dark:text-slate-400'}`}
        >
          <span className="material-symbols-outlined" style={{ fontVariationSettings: activeTab === 'maintenance-plans' ? '"FILL" 1' : '' }}>
            checklist
          </span>
          <span className="text-[10px] font-bold uppercase tracking-widest">PMP</span>
        </button>
      )}

      {showManuals && (
        <button
          onClick={() => setActiveTab('manuals')}
          className={`flex-1 flex flex-col items-center justify-center p-2 gap-1 transition-colors ${activeTab === 'manuals' ? 'text-primary' : 'text-slate-500 dark:text-slate-400'}`}
        >
          <span className="material-symbols-outlined" style={{ fontVariationSettings: activeTab === 'manuals' ? '"FILL" 1' : '' }}>
            menu_book
          </span>
          <span className="text-[10px] font-bold uppercase tracking-widest">Manuais</span>
        </button>
      )}

      {showNotices && (
        <button
          onClick={() => setActiveTab('app-notices')}
          className={`flex-1 flex flex-col items-center justify-center p-2 gap-1 transition-colors ${activeTab === 'app-notices' ? 'text-primary' : 'text-slate-500 dark:text-slate-400'}`}
        >
          <span className="material-symbols-outlined" style={{ fontVariationSettings: activeTab === 'app-notices' ? '"FILL" 1' : '' }}>
            notifications
          </span>
          <span className="text-[10px] font-bold uppercase tracking-widest">Avisos</span>
        </button>
      )}

      {showTools && (
        <button
          onClick={() => setActiveTab('tools')}
          className={`flex-1 flex flex-col items-center justify-center p-2 gap-1 transition-colors ${activeTab === 'tools' ? 'text-primary' : 'text-slate-500 dark:text-slate-400'}`}
        >
          <span className="material-symbols-outlined" style={{ fontVariationSettings: activeTab === 'tools' ? '"FILL" 1' : '' }}>
            handyman
          </span>
          <span className="text-[10px] font-bold uppercase tracking-widest">Ferramentas</span>
        </button>
      )}

      {showExtraWorkers && (
        <button
          onClick={() => setActiveTab('extra-workers')}
          className={`flex-1 flex flex-col items-center justify-center p-2 gap-1 transition-colors ${activeTab === 'extra-workers' ? 'text-primary' : 'text-slate-500 dark:text-slate-400'}`}
        >
          <span className="material-symbols-outlined" style={{ fontVariationSettings: activeTab === 'extra-workers' ? '"FILL" 1' : '' }}>
            groups
          </span>
          <span className="text-[10px] font-bold uppercase tracking-widest">MO Extra</span>
        </button>
      )}

      {showSettings && (
        <button
          onClick={() => setActiveTab('settings')}
          className={`flex-1 flex flex-col items-center justify-center p-2 gap-1 transition-colors ${activeTab === 'settings' ? 'text-primary' : 'text-slate-500 dark:text-slate-400'}`}
        >
          <span className="material-symbols-outlined" style={{ fontVariationSettings: activeTab === 'settings' ? '"FILL" 1' : '' }}>
            settings
          </span>
          <span className="text-[10px] font-bold uppercase tracking-widest text-center truncate w-full">Ajustes</span>
        </button>
      )}
    </div>
  );
};
