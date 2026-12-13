import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

(globalThis as any).__BUILD_ID__ = 'test';
let mockAllowed: string[] = [];
jest.mock('../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({ canView: (k: string) => mockAllowed.includes(k) }),
}));

import { DashboardTabs } from './DashboardTabs';

const renderTabs = (props: Partial<React.ComponentProps<typeof DashboardTabs>> = {}) => {
    const setCurrentScreen = jest.fn();
    const setActiveTab = jest.fn();
    render(
        <DashboardTabs
            currentScreen="visits-dashboard"
            setCurrentScreen={setCurrentScreen}
            ordersDashboardTab="VISITAS"
            setOrdersDashboardTab={jest.fn()}
            setActiveTab={setActiveTab}
            {...props}
        />,
    );
    return { setCurrentScreen, setActiveTab };
};

beforeEach(() => { mockAllowed = []; });

describe('DashboardTabs: aba Contratos', () => {
    it('quem vê as avaliações de contratos vê a aba "Contratos" e ela abre a gestão', () => {
        mockAllowed = ['dashboard_contracts_evaluations'];
        const { setCurrentScreen, setActiveTab } = renderTabs();
        fireEvent.click(screen.getByRole('button', { name: 'Contratos' }));
        expect(setCurrentScreen).toHaveBeenCalledWith('contracts-management');
        expect(setActiveTab).toHaveBeenCalledWith('contracts-management');
    });

    it('admin super vê a aba mesmo sem a permissão', () => {
        renderTabs({ isAdminSuper: true });
        expect(screen.getByRole('button', { name: 'Contratos' })).toBeInTheDocument();
    });

    it('sem permissão e sem ser admin super a aba não aparece', () => {
        renderTabs();
        expect(screen.queryByRole('button', { name: 'Contratos' })).toBeNull();
    });

    it('na tela de gestão de contratos a barra de abas continua visível, com Contratos ativa', () => {
        mockAllowed = ['dashboard_contracts_evaluations'];
        renderTabs({ currentScreen: 'contracts-management' });
        expect(screen.getByRole('button', { name: 'Contratos' })).toHaveClass('text-primary');
    });
});
