import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

(globalThis as any).__BUILD_ID__ = 'test';
let mockAllowed: string[] = [];
jest.mock('../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({ canView: (k: string) => mockAllowed.includes(k) }),
}));

import { DashboardTabs } from '../dashboards/DashboardTabs';
import { getManagementItems } from './managementNav';

/** O menu de telas do visual novo mostra as mesmas telas, e leva ao mesmo lugar, que as abas atuais. */
const KEYS = [
    'dashboard_services', 'dashboard_orders', 'dashboard_orders_visits', 'dashboard_units_assets_tags',
    'dashboard_contracts_evaluations', 'dashboard_vehicles', 'orders_timeline', 'dashboard_teams_shifts',
    'orders_daily_schedule', 'dashboard_orders_budgets', 'dashboard_materials', 'dashboard_central', 'marketing_posts',
];
const combos: string[][] = [[], KEYS, ...KEYS.map(k => [k])];
const cases = combos.flatMap(keys => [true, false].map(superAdmin => ({
    name: `${keys.length === KEYS.length ? 'todas' : keys[0] ?? 'nenhuma'}${superAdmin ? ' + admin super' : ''}`,
    keys, superAdmin,
})));

/** Telas renomeadas só no visual novo: nome na aba atual → nome no menu. */
const RENAMED: Record<string, string> = { Unidades: 'Disponibilidade' };
const tabName = (b: HTMLElement) => {
    const name = (b.textContent ?? '').replace(/calendar_view_week|campaign/, '').trim();
    return RENAMED[name] ?? name;
};

it.each(cases)('mesmas telas e destinos das abas: $name', ({ keys, superAdmin }) => {
    mockAllowed = keys;
    const setScreen = jest.fn();
    const setTab = jest.fn();
    const setOrdersTab = jest.fn();
    render(
        <DashboardTabs
            currentScreen="services-history"
            setCurrentScreen={setScreen}
            ordersDashboardTab="OS"
            setOrdersDashboardTab={setOrdersTab}
            setActiveTab={setTab}
            isAdminSuper={superAdmin}
        />,
    );
    const items = getManagementItems(k => keys.includes(k), superAdmin);
    const buttons = screen.queryAllByRole('button');
    expect(buttons.map(tabName).sort()).toEqual(items.map(i => i.label).sort());

    for (const button of buttons) {
        [setScreen, setTab, setOrdersTab].forEach(f => f.mockClear());
        fireEvent.click(button);
        const { target } = items.find(i => i.label === tabName(button))!;
        expect(setScreen.mock.calls).toEqual([[target.screen]]);
        expect(setTab.mock.calls).toEqual(target.activeTab ? [[target.activeTab]] : []);
        expect(setOrdersTab.mock.calls).toEqual(target.ordersTab ? [[target.ordersTab]] : []);
    }
    cleanup();
});
