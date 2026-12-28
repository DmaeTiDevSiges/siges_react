/** Filtros compartilhados: o que foi escolhido numa tela de Gestão vale nas outras que usam os mesmos filtros. */
import React from 'react';
import { act, fireEvent, render as rtlRender, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../../services/core/queryClient';

const render = (ui: React.ReactElement) => rtlRender(<QueryClientProvider client={createQueryClient()}>{ui}</QueryClientProvider>);

jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: true, hideValues: false }) }));
const mockCalls: Record<string, jest.Mock> = {};
const mockDefaults: Record<string, () => unknown> = {
    getOrdersFilters: () => Promise.resolve({ data: [], hasMore: false, total: 0 }),
    getDashboardStats: () => Promise.resolve({ ssCounts: {}, osCounts: {}, ssSectorCounts: [], osSectorCounts: [] }),
    getSystemsParent: () => Promise.resolve([{ id: 's1', description: 'Sistema 1' }]),
    getManagedContracts: () => Promise.resolve([{ id: '1', description: 'Contrato A' }, { id: '2', description: 'Contrato B' }]),
    getCompletedOS: () => Promise.resolve({ data: [], total: 0 }),
    getCompletedSS: () => Promise.resolve({ data: [], total: 0 }),
    getCanceledSS: () => Promise.resolve({ data: [], total: 0 }),
    getAssetTags: () => Promise.resolve([{ id: '7', description: 'Bombeamento' }]),
    getAssetTagSubs: () => Promise.resolve([{ id: '70', description: 'GMB 01' }]),
    getOrderTypes: () => Promise.resolve([{ id: '10', description: 'Corretiva' }, { id: '11', description: 'Preventiva' }]),
};
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, {
        get: (_t, name: string) => {
            mockCalls[name] ??= jest.fn(() => {
                if (name in mockDefaults) return mockDefaults[name]();
                if (name.startsWith('subscribe')) return { unsubscribe: jest.fn() };
                return Promise.resolve(Object.assign([], { data: [], total: 0 }));
            });
            return mockCalls[name];
        },
    }),
}));
jest.mock('../../services/core/supabase', () => ({ supabase: {} }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn(), info: jest.fn() } }));
jest.mock('@react-pdf/renderer', () => ({ StyleSheet: { create: (s: unknown) => s }, Font: { register: () => {} } }));
jest.mock('../../components/reports/OrdersListPDFButton', () => ({ OrdersListPDFButton: () => null }));
jest.mock('../../components/reports/ExcelExportButton', () => ({ ExcelExportButton: () => null }));
jest.mock('../../components/reports/RequestsListPDFButton', () => ({ RequestsListPDFButton: () => null }));
jest.mock('../../components/reports/RequestsExcelExportButton', () => ({ RequestsExcelExportButton: () => null }));
jest.mock('../Dashboards/OrdersVisitsDashboardAdmin', () => ({
    OrdersVisitsDashboardAdmin: (props: { onFiltersChange: (f: object) => void; onAppliedFiltersChange: (f: object) => void }) => (
        <button onClick={() => { props.onFiltersChange({ contractId: ['2'] }); props.onAppliedFiltersChange({ contractId: ['2'] }); }}>aplicar contrato B</button>
    ),
}));
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: () => true, canCreate: () => false, canEdit: () => false, canDelete: () => false }) }));
const mockScope = { clientIds: ['1'], scopeReady: true };
jest.mock('../../hooks/useClientScope', () => ({ useClientScope: () => mockScope }));
jest.mock('../../hooks/useOrderFollow', () => ({ useOrderFollow: () => ({ isFollowing: () => false, isOrderFollowed: () => false, toggleFollow: jest.fn(), followedIds: [], followedOrderIds: [] }) }));
jest.mock('../../utils/scheduleIdleTask', () => ({ scheduleIdleTask: (fn: () => void) => { fn(); return () => undefined; } }));

import { OrdersRequestsDashboardAdmin } from './OrdersRequestsDashboardAdmin';
import { OrdersRequestsPeriodDashboardAdmin } from './OrdersRequestsPeriodDashboardAdmin';
import { ServicesRequestsDashboardAdmin } from '../ServiceRequest/ServicesRequestsDashboardAdmin';

const user = { id: '3', companyId: '1', departmentId: '1', name: 'Gestor' } as never;
const save = (filters: object) => {
    localStorage.setItem('advancedOrdersFilters', JSON.stringify(filters));
    localStorage.setItem('appliedOrdersFilters', JSON.stringify(filters));
    localStorage.setItem('hasAppliedOrdersFilters', 'true');
};
const applied = () => JSON.parse(localStorage.getItem('appliedOrdersFilters') || '{}');
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 50)); });
const visit = async (ui: React.ReactElement) => {
    const { unmount } = render(ui);
    await settle();
    return unmount;
};

beforeAll(() => {
    window.matchMedia = ((query: string) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as never;
    window.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} } as never;
});
beforeEach(() => {
    localStorage.clear();
    Object.values(mockCalls).forEach(m => m.mockClear());
});

it("aplicar em SS's não apaga o contrato escolhido em OS's", async () => {
    localStorage.setItem('osdash_cacheCompanyScope', '1');
    save({ contractId: ['1'], orderTypeId: ['10'], unitId: ['5'] });
    render(<ServicesRequestsDashboardAdmin currentUser={user} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: /^Filtros/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Aplicar filtros/ }));
    await settle();
    expect(applied()).toMatchObject({ contractId: ['1'], orderTypeId: ['10'], unitId: ['5'] });
    // A SS não tem contrato: ele fica guardado, mas não restringe a consulta.
    expect(mockCalls.getOrdersFilters.mock.calls.at(-1)![0].contractId).toBeUndefined();
});

it.each([
    ["OS's", OrdersRequestsDashboardAdmin],
    ["OS's por período", OrdersRequestsPeriodDashboardAdmin],
])("%s: primeira entrada mantém o que foi escolhido em outra tela", async (_name, Screen) => {
    save({ contractId: ['1'], orderTypeId: ['10'] });
    await visit(<Screen currentUser={user} activeTab="OS" />);
    expect(applied()).toMatchObject({ contractId: ['1'], orderTypeId: ['10'] });
});

it("OS's: dados de outra empresa continuam descartando os filtros", async () => {
    localStorage.setItem('osdash_cacheCompanyScope', '5');
    save({ contractId: ['1'], orderTypeId: ['10'] });
    await visit(<OrdersRequestsDashboardAdmin currentUser={user} activeTab="OS" />);
    expect(applied().orderTypeId).toBeUndefined();
});

it.each([
    ["OS's", OrdersRequestsDashboardAdmin],
    ["SS's", ServicesRequestsDashboardAdmin],
])("%s: ao voltar, recarrega a lista só se o filtro mudou em outra tela", async (_name, Screen) => {
    localStorage.setItem('osdash_cacheCompanyScope', '1');
    save({ contractId: ['1'], orderTypeId: ['10'] });
    (await visit(<Screen currentUser={user} activeTab="OS" />))();
    mockCalls.getOrdersFilters.mockClear();

    (await visit(<Screen currentUser={user} activeTab="OS" />))();
    expect(mockCalls.getOrdersFilters).not.toHaveBeenCalled();

    save({ contractId: ['1'], orderTypeId: ['11'] });
    await visit(<Screen currentUser={user} activeTab="OS" />);
    await waitFor(() => expect(mockCalls.getOrdersFilters).toHaveBeenCalled());
    expect(mockCalls.getOrdersFilters.mock.calls.at(-1)![0].orderTypeId).toEqual(['11']);
});

it("trocar o contrato em Visitas e voltar para OS's refaz a busca com o contrato novo", async () => {
    localStorage.setItem('osdash_cacheCompanyScope', '1');
    save({ contractId: ['1'] });
    // No app, OS's e Visitas são o mesmo componente na mesma posição: só a aba muda.
    const client = createQueryClient();
    const tab = (activeTab: 'OS' | 'VISITAS') => <QueryClientProvider client={client}><OrdersRequestsDashboardAdmin currentUser={user} activeTab={activeTab} /></QueryClientProvider>;
    const { rerender } = rtlRender(tab('OS'));
    await settle();
    rerender(tab('VISITAS'));
    fireEvent.click(await screen.findByRole('button', { name: 'aplicar contrato B' }));
    await settle();
    mockCalls.getOrdersFilters.mockClear();
    mockCalls.getOpenOS.mockClear();

    rerender(tab('OS'));
    await settle();
    expect(mockCalls.getOrdersFilters.mock.calls.at(-1)?.[0].contractId).toEqual(['2']);
    expect(mockCalls.getOpenOS.mock.calls.at(-1)?.[0].contractId).toEqual(['2']);
    expect(applied().contractId).toEqual(['2']);
});

it.each([
    ["OS's", OrdersRequestsDashboardAdmin],
    ["OS's por período", OrdersRequestsPeriodDashboardAdmin],
    ["SS's", ServicesRequestsDashboardAdmin],
])("%s: ao voltar com o mesmo setor, as posições carregam mesmo sem a cópia guardada no navegador", async (_name, Screen) => {
    localStorage.setItem('osdash_cacheCompanyScope', '1');
    save({ contractId: ['1'], assetTagId: ['7'] });
    (await visit(<Screen currentUser={user} activeTab="OS" />))();
    // A gravação da cópia pode falhar (armazenamento cheio) ou ser cancelada ao sair da tela.
    localStorage.removeItem('cachedAssetTagSubs');

    await visit(<Screen currentUser={user} activeTab="OS" />);
    fireEvent.click(screen.getByRole('button', { name: /^Filtros/ }));
    fireEvent.click(await screen.findByRole('button', { name: /^Posições/ }));
    expect(await screen.findByText('GMB 01')).toBeInTheDocument();
});
