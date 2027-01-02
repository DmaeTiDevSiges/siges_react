/** Linha compacta de filtros nas telas de OS's e no Cronograma: só no estilo Novo. */
import React from 'react';
import { act, fireEvent, render as rtlRender, screen, waitFor, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../../services/core/queryClient';

const render = (ui: React.ReactElement) => rtlRender(<QueryClientProvider client={createQueryClient()}>{ui}</QueryClientProvider>);

let mockV2 = true;
jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: mockV2, hideValues: false }) }));
const mockCalls: Record<string, jest.Mock> = {};
const mockDefaults: Record<string, () => unknown> = {
    getOrdersFilters: () => Promise.resolve({ data: [], hasMore: false, total: 0 }),
    getDashboardStats: () => Promise.resolve({ ssCounts: {}, osCounts: {}, ssSectorCounts: [], osSectorCounts: [] }),
    getManagedContracts: () => Promise.resolve([{ id: '1', description: 'Contrato A' }, { id: '2', description: 'Contrato B' }]),
    getOrderTypes: () => Promise.resolve([{ id: '10', description: 'Corretiva' }, { id: '11', description: 'Preventiva' }]),
    getAssetTags: () => Promise.resolve([{ id: '3', description: 'Elétrica' }, { id: '4', description: 'Mecânica' }]),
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
const mockToastError = jest.fn();
jest.mock('sonner', () => ({ toast: { error: (...a: unknown[]) => mockToastError(...a), success: jest.fn(), info: jest.fn() } }));
jest.mock('@react-pdf/renderer', () => ({ StyleSheet: { create: (s: unknown) => s }, Font: { register: () => {} }, pdf: () => ({}), Document: () => null, Page: () => null, Text: () => null, View: () => null, Image: () => null, Svg: () => null, Path: () => null, Circle: () => null, Rect: () => null, Line: () => null, G: () => null, Link: () => null }));
jest.mock('../../components/reports/OrdersListPDFButton', () => ({ OrdersListPDFButton: () => null }));
jest.mock('../../components/reports/ExcelExportButton', () => ({ ExcelExportButton: () => null }));
jest.mock('../../components/reports/RequestsListPDFButton', () => ({ RequestsListPDFButton: () => null }));
jest.mock('../../components/reports/RequestsExcelExportButton', () => ({ RequestsExcelExportButton: () => null }));
jest.mock('../Dashboards/OrdersVisitsDashboardAdmin', () => ({ OrdersVisitsDashboardAdmin: () => null }));
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: () => true, canCreate: () => false, canEdit: () => false, canDelete: () => false }) }));
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: null }) }));
const mockScope = { clientIds: undefined, scopeReady: true };
jest.mock('../../hooks/useClientScope', () => ({ useClientScope: () => mockScope }));
jest.mock('../../hooks/useOrderFollow', () => ({ useOrderFollow: () => ({ isFollowing: () => false, isOrderFollowed: () => false, toggleFollow: jest.fn(), followedIds: [], followedOrderIds: [] }) }));

import { OrdersRequestsDashboardAdmin } from './OrdersRequestsDashboardAdmin';
import { OrdersRequestsPeriodDashboardAdmin } from './OrdersRequestsPeriodDashboardAdmin';
import { GrantDashboardScreen } from '../Dashboards/DashboardGrantScreen';

const user = { id: '3', companyId: '1', departmentId: '1', name: 'Gestor' } as never;
const saveFilters = (prefix: string, filters: object) => {
    localStorage.setItem(`${prefix}advancedOrdersFilters`, JSON.stringify(filters));
    localStorage.setItem(`${prefix}appliedOrdersFilters`, JSON.stringify(filters));
};
const button = (name: string | RegExp) => screen.queryByRole('button', { name });
const lastFilters = () => mockCalls.getOrdersFilters.mock.calls.at(-1)![0];

beforeAll(() => {
    window.matchMedia = ((query: string) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as never;
    window.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} } as never;
});
beforeEach(() => {
    mockV2 = true;
    localStorage.clear();
    mockToastError.mockClear();
    Object.values(mockCalls).forEach(m => m.mockClear());
    localStorage.setItem('osdash_cacheCompanyScope', '1');
    localStorage.setItem('hasAppliedOrdersFilters', 'true');
    saveFilters('', { contractId: ['1'], orderTypeId: ['10'], unitId: ['5'] });
    saveFilters('grant_', { contractId: ['1'], assetTagId: ['3'], orderTypeId: ['10'] });
});

const screens = [
    ["OS's em aberto", () => <OrdersRequestsDashboardAdmin currentUser={user} activeTab="OS" />, false],
    ["OS's por período", () => <OrdersRequestsPeriodDashboardAdmin currentUser={user} activeTab="OS" />, true],
    ['Cronograma', () => <GrantDashboardScreen currentUser={user} />, false],
] as const;

describe.each(screens)('%s', (_name, ui, hasPeriod) => {
    it('estilo Atual: barra e "Filtrar" continuam, sem a linha nova', async () => {
        mockV2 = false;
        render(ui());
        expect(await screen.findByText(/^Filtrar$/i)).toBeInTheDocument();
        expect(screen.getByText('EQ.RESPONSAVEL')).toBeInTheDocument();
        expect(button(/^Filtros, /)).toBeNull();
    });

    it('estilo Novo: linha compacta no lugar da barra', async () => {
        render(ui());
        expect(await screen.findByRole('button', { name: /^Filtros, \d em uso$/ })).toBeInTheDocument();
        expect(screen.queryByText(/^Filtrar$/i)).toBeNull();
        expect(screen.queryByText('EQ.RESPONSAVEL')).toBeNull();
        expect(!!button(/^Período: /)).toBe(hasPeriod);
    });
});

describe.each(screens.slice(0, 2))('%s, estilo Novo', (_name, ui) => {
    it('remover uma etiqueta refaz a consulta sem aquele filtro', async () => {
        render(ui());
        fireEvent.click(await screen.findByRole('button', { name: 'Remover filtro Tipo OS' }));
        await waitFor(() => expect(lastFilters().orderTypeId).toEqual([]));
        expect(lastFilters()).toEqual(expect.objectContaining({ contractId: ['1'], unitId: ['5'] }));
        expect(button('Remover filtro Tipo OS')).toBeNull();
    });

    it('uma busca só, pela lupa', async () => {
        render(ui());
        await screen.findByRole('button', { name: /^Filtros/ });
        expect(screen.queryByPlaceholderText('Buscar SS/OS')).toBeNull();
        fireEvent.click(button('Buscar SS/OS')!);
        fireEvent.change(screen.getByPlaceholderText('Buscar SS/OS'), { target: { value: 'OS-1' } });
        await act(async () => { fireEvent.submit(screen.getByPlaceholderText('Buscar SS/OS')); });
        expect(mockCalls.getOrderByMask).toHaveBeenCalledWith('OS-1');
    });
});

it("OS's: alterna entre cartões e lista e guarda a escolha", async () => {
    // Primeira entrada da sessão busca no serviço; as seguintes usam o cache.
    const open = [{ id: '70', orderMask: '70.1.2026', parentId: 7, statusId: 5, statusDescription: 'EXECUÇÃO', requestedAt: '2026-01-01T08:00:00' }];
    mockDefaults.getOpenOS = () => Promise.resolve(open);
    const seedCache = () => ['osdash_cachedOpenOS_v2', 'cachedRecentRequests_v4'].forEach(key => localStorage.setItem(key, JSON.stringify(open)));
    seedCache();
    const { unmount } = render(<OrdersRequestsDashboardAdmin currentUser={user} activeTab="OS" />);
    expect(await screen.findByText('70.1.2026')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: "OS's abertas" })).toBeNull();
    fireEvent.click(button('Ver em lista')!);
    expect(within(screen.getByRole('list', { name: "OS's abertas" })).getByText('70.1.2026')).toBeInTheDocument();
    unmount();
    seedCache();
    render(<OrdersRequestsDashboardAdmin currentUser={user} activeTab="OS" />);
    expect(await screen.findByRole('list', { name: "OS's abertas" })).toBeInTheDocument();
    fireEvent.click(button('Ver em cartões')!);
    expect(screen.queryByRole('list', { name: "OS's abertas" })).toBeNull();
    delete mockDefaults.getOpenOS;
});

it("OS's por período: alterna entre cartões e lista", async () => {
    const original = mockDefaults.getOrdersFilters;
    mockDefaults.getOrdersFilters = () => Promise.resolve({ data: [{ id: '70', orderMask: '70.1.2026', statusId: 8, statusDescription: 'CONCLUIDA', date: new Date().toISOString() }], hasMore: false, total: 1 });
    try {
        render(<OrdersRequestsPeriodDashboardAdmin currentUser={user} activeTab="OS" />);
        fireEvent.click(await screen.findByRole('button', { name: 'Remover filtro Tipo OS' })); // força a consulta
        expect(await screen.findByText('70.1.2026')).toBeInTheDocument();
        fireEvent.click(button('Ver em lista')!);
        expect(within(screen.getByRole('list', { name: "OS's do período" })).getByText('70.1.2026')).toBeInTheDocument();
        fireEvent.click(button('Ver em cartões')!);
        expect(screen.queryByRole('list', { name: "OS's do período" })).toBeNull();
        expect(screen.getByText('70.1.2026')).toBeInTheDocument();
    } finally {
        mockDefaults.getOrdersFilters = original;
    }
});

it("OS's: voltar à tela com a lista vazia mostra as seções, não o esqueleto", async () => {
    const sections = () => screen.findByRole('heading', { name: "SS's Não Programadas" });
    const { unmount } = render(<OrdersRequestsDashboardAdmin currentUser={user} activeTab="OS" />);
    expect(await sections()).toBeInTheDocument();
    unmount();
    render(<OrdersRequestsDashboardAdmin currentUser={user} activeTab="OS" />);
    expect(await sections()).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Carregando ordens de serviço' })).toBeNull();
});

it("OS's: sem líder disponível, não há botão de líderes, faixa nem aviso", async () => {
    const users = [{ id: '13', nameShort: 'Deslogado', isTeamLeader: true, statusId: 2, isAvailable: false, companyId: '9', companyName: 'Empresa' }];
    mockDefaults.getUsers = () => Promise.resolve(users);
    localStorage.setItem('cachedUsers', JSON.stringify(users));
    localStorage.setItem('os_leaders_collapsed', 'false');
    localStorage.setItem('cachedRecentRequests_v4', JSON.stringify([{ id: '70' }]));
    render(<OrdersRequestsDashboardAdmin currentUser={user} activeTab="OS" />);
    expect(await screen.findByRole('heading', { name: "SS's Não Programadas" })).toBeInTheDocument();
    expect(screen.queryByText(/líder disponível|Carregando líderes/)).toBeNull();
    expect(screen.queryByRole('button', { name: /(Mostrar|Recolher) líderes/ })).toBeNull();
    expect(document.getElementById('os-leaders-strip')).toBeNull();
    delete mockDefaults.getUsers;
});

it("OS's: a faixa mostra líder disponível ou em visita; indisponível fica fora", async () => {
    const leader = (id: string, nameShort: string, extra: object) => ({ id, nameShort, isTeamLeader: true, statusId: 2, isAvailable: false, companyId: '9', companyName: 'Empresa', ...extra });
    const users = [leader('11', 'Disponível', { isAvailable: true }), leader('12', 'Em visita', { ovIdInProgress: '5' }), leader('13', 'Deslogado', {})];
    mockDefaults.getUsers = () => Promise.resolve(users);
    localStorage.setItem('cachedUsers', JSON.stringify(users));
    localStorage.setItem('cachedRecentRequests_v4', JSON.stringify([{ id: '70' }]));
    localStorage.setItem('os_leaders_collapsed', 'false');
    render(<OrdersRequestsDashboardAdmin currentUser={user} activeTab="OS" />);
    expect(await screen.findByText('Disponível')).toBeInTheDocument();
    expect(screen.getByText('Em visita')).toBeInTheDocument();
    expect(screen.queryByText('Deslogado')).toBeNull();
    expect(within(button('Recolher líderes')!).getByText('2')).toBeInTheDocument();
    delete mockDefaults.getUsers;
});

it("OS's: sem contrato, avisa e o painel continua aberto", async () => {
    saveFilters('', { contractId: [], orderTypeId: ['10'] });
    mockDefaults.getManagedContracts = () => Promise.resolve([]);
    render(<OrdersRequestsPeriodDashboardAdmin currentUser={user} activeTab="OS" />);
    fireEvent.click(await screen.findByRole('button', { name: /^Filtros/ }));
    const panel = screen.getByRole('dialog', { name: 'Filtros' });
    fireEvent.click(within(panel).getByRole('button', { name: 'Aplicar filtros' }));
    expect(mockToastError).toHaveBeenCalledWith('Selecione ao menos um contrato para filtrar');
    expect(screen.getByRole('dialog', { name: 'Filtros' })).toBeInTheDocument();
});

it("OS's no modo prestadora: filtros ocultos também não aparecem no painel", async () => {
    localStorage.setItem('osdash_cacheCompanyScope', '5');
    render(<OrdersRequestsDashboardAdmin currentUser={{ id: '3', companyId: '5' } as never} providerCompanyId="5" activeTab="OS" />);
    fireEvent.click(await screen.findByRole('button', { name: /^Filtros/ }));
    const panel = within(screen.getByRole('dialog', { name: 'Filtros' }));
    expect(panel.getByRole('button', { name: /^Eq. responsável/ })).toBeInTheDocument();
    expect(panel.queryByRole('button', { name: /^Eq. solicitante/ })).toBeNull();
    expect(panel.queryByRole('button', { name: /^Sistema/ })).toBeNull();
});

it('Cronograma: o painel tem PMP', async () => {
    render(<GrantDashboardScreen currentUser={user} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Filtros/ }));
    expect(within(screen.getByRole('dialog', { name: 'Filtros' })).getByRole('button', { name: /^PMP/ })).toBeInTheDocument();
});

it("SS's não programadas: períodos e setores contam e filtram a lista carregada, sem nova busca", async () => {
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    const ss = (id: string, days: number, sector: string) => ({
        id, orderMask: `${id}.0.2026`, statusId: 1, requestedAt: ago(days), assetTagId: sector, assetTagDescription: `SETOR ${sector}`,
    });
    const list = [ss('80', 2, '1'), ss('81', 12, '1'), ss('82', 20, '2'), ss('83', 40, '2')];
    mockDefaults.getUnscheduledSS = () => Promise.resolve(list);
    localStorage.setItem('osdash_cachedUnscheduledSS_v2', JSON.stringify(list));
    localStorage.setItem('cachedRecentRequests_v4', JSON.stringify(list));
    render(<OrdersRequestsDashboardAdmin currentUser={user} activeTab="OS" />);
    expect(await screen.findByRole('button', { name: 'Todas: 4' })).toBeInTheDocument();
    expect(button('Até 7 dias: 1')).toBeInTheDocument();
    expect(button('> 30 dias: 1')).toBeInTheDocument();
    const searches = mockCalls.getUnscheduledSS?.mock.calls.length ?? 0;

    fireEvent.click(button('8-30 dias: 2')!);
    expect(screen.queryByText('80.0.2026')).toBeNull();
    expect(screen.getByText('81.0.2026')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('combobox', { name: "Setores das SS's: todos" }));
    fireEvent.click(screen.getByRole('option', { name: /SETOR 2 \(1\)/ }));
    expect(screen.queryByText('81.0.2026')).toBeNull();
    expect(screen.getByText('82.0.2026')).toBeInTheDocument();
    expect(mockCalls.getUnscheduledSS?.mock.calls.length ?? 0).toBe(searches);
});
