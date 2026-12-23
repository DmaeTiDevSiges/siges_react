import React from 'react';
import { fireEvent, render, renderHook, screen } from '@testing-library/react';

(globalThis as any).__BUILD_ID__ = 'test';
let mockAllowed: string[] = [];
jest.mock('../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({
        canView: (k: string) => mockAllowed.includes(k), canSearch: () => false, canCreate: () => false, canEdit: () => false, canDelete: () => false,
    }),
}));
jest.mock('../shell/useSuppliersMenu', () => ({ useSuppliersMenu: () => false }));
jest.mock('../shell/useBottomNavHeight', () => ({ useBottomNavHeight: () => undefined }));

import { DashboardTabs } from './DashboardTabs';
import { Sidebar } from '../shell/Sidebar';
import { BottomNav } from '../shell/BottomNav';
import { useHomeShortcuts } from '../shell/useHomeShortcuts';
import { UiVersionProvider } from '../../contexts/UiVersionContext';
import { hasHeaderBack } from '../../app/screenBack';

const renderTabs = (currentScreen = 'visits-dashboard') => {
    const setCurrentScreen = jest.fn();
    const setActiveTab = jest.fn();
    render(<DashboardTabs currentScreen={currentScreen} setCurrentScreen={setCurrentScreen} ordersDashboardTab="VISITAS" setOrdersDashboardTab={jest.fn()} setActiveTab={setActiveTab} />);
    return { setCurrentScreen, setActiveTab };
};
beforeEach(() => { mockAllowed = []; });

describe('Gestão > Ativos na navegação', () => {
    it('a aba aparece depois de Unidades e abre a tela', () => {
        mockAllowed = ['dashboard_units_assets_tags', 'dashboard_assets'];
        const { setCurrentScreen, setActiveTab } = renderTabs();
        expect(screen.getAllByRole('button').map(b => b.textContent)).toEqual(['Unidades', 'Ativos']);
        fireEvent.click(screen.getByRole('button', { name: 'Ativos' }));
        expect(setCurrentScreen).toHaveBeenCalledWith('assets-management');
        expect(setActiveTab).toHaveBeenCalledWith('assets-management');
    });

    it('sem a permissão a aba não aparece', () => {
        mockAllowed = ['dashboard_units_assets_tags'];
        renderTabs();
        expect(screen.queryByRole('button', { name: 'Ativos' })).toBeNull();
    });

    it('na própria tela a barra continua visível, com Ativos ativa e sem seta de voltar', () => {
        mockAllowed = ['dashboard_assets'];
        renderTabs('assets-management');
        expect(screen.getByRole('button', { name: 'Ativos' })).toHaveClass('text-primary');
        expect(hasHeaderBack('assets-management')).toBe(false);
    });

    it('quem só tem esta permissão entra em Gestão pelo menu lateral, pela barra inferior e pelo atalho', () => {
        mockAllowed = ['dashboard_assets'];
        const onNavigate = jest.fn();
        const { unmount } = render(<UiVersionProvider><Sidebar onNavigate={onNavigate} activeTab="dashboard" isCollapsed={false} onToggleCollapse={jest.fn()} /></UiVersionProvider>);
        fireEvent.click(screen.getByText('Gestão'));
        expect(onNavigate).toHaveBeenCalledWith('assets-management');
        unmount();
        const setActiveTab = jest.fn();
        render(<UiVersionProvider><BottomNav activeTab="dashboard" setActiveTab={setActiveTab} /></UiVersionProvider>);
        fireEvent.click(screen.getByText('Gestão'));
        expect(setActiveTab).toHaveBeenCalledWith('assets-management');
        const navigate = jest.fn();
        const { result } = renderHook(() => useHomeShortcuts(navigate as any, {} as any));
        result.current.find(item => item.id === 'gestao')!.onClick();
        expect(navigate).toHaveBeenCalledWith('assets-management');
    });
});
