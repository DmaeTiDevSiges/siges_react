import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: true }) }));
// Sem nenhuma permissão: a Ajuda é para todos.
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: () => false, canSearch: () => false, permissions: [] }) }));
jest.mock('./useSuppliersMenu', () => ({ useSuppliersMenu: () => false }));
jest.mock('./SidebarFooter', () => ({ SidebarFooter: () => null }));

import { BottomNav } from './BottomNav';
import { Sidebar } from './Sidebar';

const help = () => screen.getByRole('button', { name: /Ajuda/ });

it('menu lateral: Ajuda para qualquer perfil, por último', () => {
    const onNavigate = jest.fn();
    render(<Sidebar onManagementSelect={jest.fn()} onNavigate={onNavigate} activeTab="help" isAdmin />);
    fireEvent.click(help());
    expect(onNavigate).toHaveBeenCalledWith('help');
    expect(help()).toHaveAttribute('aria-current', 'page');
    expect(screen.getAllByRole('button').pop()).toBe(help());
});

it('menu inferior: Ajuda para qualquer perfil, por último', () => {
    const setActiveTab = jest.fn();
    const { rerender } = render(<BottomNav onManagementSelect={jest.fn()} activeTab="dashboard" setActiveTab={setActiveTab} isAdmin />);
    expect(screen.getAllByRole('button').pop()).toBe(help());
    expect(help()).not.toHaveClass('text-primary');
    fireEvent.click(help());
    expect(setActiveTab).toHaveBeenCalledWith('help');
    rerender(<BottomNav onManagementSelect={jest.fn()} activeTab="help" setActiveTab={setActiveTab} isAdmin />);
    expect(help()).toHaveClass('text-primary');
});

it('menu inferior: Ajustes continua abrindo Ajustes', () => {
    const setActiveTab = jest.fn();
    render(<BottomNav onManagementSelect={jest.fn()} activeTab="settings" setActiveTab={setActiveTab} isAdmin />);
    const settings = screen.getByRole('button', { name: /Ajustes/ });
    expect(settings).toHaveClass('text-primary');
    fireEvent.click(settings);
    expect(setActiveTab).toHaveBeenCalledWith('settings');
});
