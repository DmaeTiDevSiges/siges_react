import { fireEvent, render, screen } from '@testing-library/react';

let mockAllowed: string[] = [];
jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: true }) }));
jest.mock('../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({ canView: (key: string) => mockAllowed.includes(key), canSearch: () => false, permissions: [] }),
}));
jest.mock('./useSuppliersMenu', () => ({ useSuppliersMenu: () => false }));

import { BottomNav } from './BottomNav';
import { Sidebar } from './Sidebar';

// O botão "Gestão" abre em OS's; sem acesso, na primeira tela permitida.
const CASES: [string[], string][] = [
    [['dashboard_services', 'dashboard_orders', 'dashboard_orders_visits'], 'orders'],
    [['dashboard_services', 'dashboard_orders_visits'], 'ss'],
    [['dashboard_orders_visits', 'dashboard_orders_budgets'], 'visits'],
    [['dashboard_orders_budgets'], 'budgets-dashboard'],
];

it.each(CASES)('menu lateral: com %j abre %s', (allowed, tab) => {
    mockAllowed = allowed;
    const onNavigate = jest.fn();
    render(<Sidebar onNavigate={onNavigate} activeTab="dashboard" />);
    fireEvent.click(screen.getByRole('button', { name: /Gestão/ }));
    expect(onNavigate).toHaveBeenCalledWith(tab);
});

it.each(CASES)('barra do celular: com %j abre %s', (allowed, tab) => {
    mockAllowed = allowed;
    const setActiveTab = jest.fn();
    render(<BottomNav activeTab="dashboard" setActiveTab={setActiveTab} />);
    fireEvent.click(screen.getByRole('button', { name: /Gestão/ }));
    expect(setActiveTab).toHaveBeenCalledWith(tab);
});
