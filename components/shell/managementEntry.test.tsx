import { fireEvent, render, screen } from '@testing-library/react';

let mockAllowed: string[] = [];
jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: true }) }));
jest.mock('../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({ canView: (key: string) => mockAllowed.includes(key), canSearch: () => false, permissions: [] }),
}));
jest.mock('./useSuppliersMenu', () => ({ useSuppliersMenu: () => false }));

import { BottomNav } from './BottomNav';
import { Sidebar } from './Sidebar';
import { saveLastManagementItem } from './managementNav';

beforeEach(() => localStorage.clear());

// Sem última tela guardada, o botão "Gestão" abre em OS's; sem acesso, na primeira tela permitida.
const CASES: [string[], string][] = [
    [['dashboard_services', 'dashboard_orders', 'dashboard_orders_visits'], 'orders'],
    [['dashboard_services', 'dashboard_orders_visits'], 'ss'],
    [['dashboard_orders_visits', 'dashboard_orders_budgets'], 'visits'],
    [['dashboard_orders_budgets'], 'budgets-dashboard'],
];

it.each(CASES)('menu lateral: com %j abre %s', (allowed, tab) => {
    mockAllowed = allowed;
    const onNavigate = jest.fn();
    render(<Sidebar onManagementSelect={jest.fn()} onNavigate={onNavigate} activeTab="dashboard" />);
    fireEvent.click(screen.getByRole('button', { name: /Gestão/ }));
    expect(onNavigate).toHaveBeenCalledWith(tab);
});

it.each(CASES)('barra do celular: com %j abre %s', (allowed, tab) => {
    mockAllowed = allowed;
    const setActiveTab = jest.fn();
    render(<BottomNav onManagementSelect={jest.fn()} activeTab="dashboard" setActiveTab={setActiveTab} />);
    fireEvent.click(screen.getByRole('button', { name: /Gestão/ }));
    expect(setActiveTab).toHaveBeenCalledWith(tab);
});

describe.each(['menu lateral', 'barra do celular'])('última tela de Gestão: %s', where => {
    const clickManagement = (activeTab: any = 'dashboard') => {
        const onSelect = jest.fn();
        const onDefault = jest.fn();
        render(where === 'menu lateral'
            ? <Sidebar onNavigate={onDefault} onManagementSelect={onSelect} activeTab={activeTab} />
            : <BottomNav setActiveTab={onDefault} onManagementSelect={onSelect} activeTab={activeTab} />);
        fireEvent.click(screen.getByRole('button', { name: /Gestão/ }));
        return { onSelect, onDefault };
    };

    it('reabre a última tela usada', () => {
        mockAllowed = ['dashboard_orders', 'orders_daily_schedule'];
        saveLastManagementItem('schedule');
        const { onSelect, onDefault } = clickManagement();
        expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'schedule' }));
        expect(onDefault).not.toHaveBeenCalled();
    });

    it('sem acesso à última tela, abre a padrão', () => {
        mockAllowed = ['dashboard_orders'];
        saveLastManagementItem('schedule');
        const { onSelect, onDefault } = clickManagement();
        expect(onSelect).not.toHaveBeenCalled();
        expect(onDefault).toHaveBeenCalledWith('orders');
    });
});
