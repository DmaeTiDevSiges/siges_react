import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

let mockAllowed = false;
jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: true }) }));
jest.mock('../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({ canView: (key: string) => key === 'community' && mockAllowed, canSearch: () => false, permissions: [] }),
}));
jest.mock('./useSuppliersMenu', () => ({ useSuppliersMenu: () => false }));
jest.mock('./SidebarFooter', () => ({ SidebarFooter: () => null }));

import { BottomNav } from './BottomNav';
import { Sidebar } from './Sidebar';

const onSelect = jest.fn();
const menus: [string, (isAdminSuper: boolean) => React.ReactElement][] = [
    ['lateral', isAdminSuper => <Sidebar onManagementSelect={jest.fn()} onNavigate={onSelect} activeTab="community" isAdminSuper={isAdminSuper} isAdmin />],
    ['inferior', isAdminSuper => <BottomNav onManagementSelect={jest.fn()} setActiveTab={onSelect} activeTab="community" isAdminSuper={isAdminSuper} isAdmin />],
];
const item = () => screen.queryByRole('button', { name: /Comunidade/ });

beforeEach(() => { onSelect.mockClear(); mockAllowed = false; });

describe.each(menus)('menu %s', (_name, menu) => {
    it('sem a permissão, não mostra (nem para administrador de empresa)', () => {
        render(menu(false));
        expect(item()).toBeNull();
    });

    it('com a permissão, abre a Comunidade', () => {
        mockAllowed = true;
        render(menu(false));
        fireEvent.click(item()!);
        expect(onSelect).toHaveBeenCalledWith('community');
    });

    it('Super Admin sempre vê', () => {
        render(menu(true));
        expect(item()).not.toBeNull();
    });
});
