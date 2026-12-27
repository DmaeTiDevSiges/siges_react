import { fireEvent, render as rtlRender, screen, waitFor, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../../services/core/queryClient';

// Mesmo provedor do index.tsx
const render = (ui: import('react').ReactElement) => rtlRender(<QueryClientProvider client={createQueryClient()}>{ui}</QueryClientProvider>);

const mockCalls: { method: string; args: unknown[] }[] = [];
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, {
        get: (_t, name: string) => (...args: unknown[]) => {
            mockCalls.push({ method: name, args });
            if (name.startsWith('subscribe')) return { unsubscribe: jest.fn() };
            // Lista vazia que também serve de resposta paginada.
            return Promise.resolve(Object.assign([], { data: [], total: 0 }));
        },
    }),
}));
jest.mock('../../services/core/supabase', () => ({ supabase: {} }));
// react-pdf é só ESM: o gerador fica fora destes testes.
// Sem `virtual: true` (o pacote existe): o Jest guarda o id do módulo por processo e o virtual
// vazava para outros testes, que passavam a carregar o react-pdf real.
jest.mock('@react-pdf/renderer', () => ({ StyleSheet: { create: (s: unknown) => s }, Font: { register: () => {} }, pdf: () => ({}), Document: () => null, Page: () => null, Text: () => null, View: () => null, Image: () => null, Svg: () => null, Path: () => null, Circle: () => null, Rect: () => null, Line: () => null, G: () => null, Link: () => null }));
jest.mock('../../components/reports/OrdersListPDFButton', () => ({ OrdersListPDFButton: () => null }));
jest.mock('../../components/reports/ExcelExportButton', () => ({ ExcelExportButton: () => null }));
jest.mock('../../components/reports/RequestsListPDFButton', () => ({ RequestsListPDFButton: () => null }));
jest.mock('../../components/reports/RequestsExcelExportButton', () => ({ RequestsExcelExportButton: () => null }));
const mockVisitsProps = jest.fn();
jest.mock('../Dashboards/OrdersVisitsDashboardAdmin', () => ({
    OrdersVisitsDashboardAdmin: (props: unknown) => { mockVisitsProps(props); return null; },
}));
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: () => true, canCreate: () => false, canEdit: () => false }) }));
jest.mock('../../hooks/useClientScope', () => ({ useClientScope: () => ({ clientIds: undefined, scopeReady: false }) }));
jest.mock('../../hooks/useOrderFollow', () => ({ useOrderFollow: () => ({ isFollowing: () => false, toggleFollow: jest.fn(), followedIds: [] }) }));

import { OrdersRequestsDashboardAdmin } from './OrdersRequestsDashboardAdmin';
import { OrdersRequestsPeriodDashboardAdmin } from './OrdersRequestsPeriodDashboardAdmin';

const saved = (key: string) => JSON.parse(localStorage.getItem(key) || '{}');
const user = { id: '3', companyId: '5', name: 'Prestador' } as never;

beforeAll(() => {
    window.matchMedia = ((query: string) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as never;
    window.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} } as never;
});

beforeEach(() => {
    localStorage.clear();
    mockCalls.length = 0;
    mockVisitsProps.mockReset();
    const filters = JSON.stringify({ contractId: ['1'], responsibleTeamId: ['7'], causeReasonId: ['2'] });
    localStorage.setItem('osdash_cacheCompanyScope', '5');
    localStorage.setItem('advancedOrdersFilters', filters);
    localStorage.setItem('appliedOrdersFilters', filters);
    localStorage.setItem('hasAppliedOrdersFilters', 'true');
});

describe.each([
    ['Online', OrdersRequestsDashboardAdmin],
    ['Período', OrdersRequestsPeriodDashboardAdmin],
])('prestador: filtro EQ.RESPONSAVEL (%s)', (_name, Screen) => {
    const open = (activeTab: 'OS' | 'VISITAS') =>
        render(<Screen currentUser={user} providerCompanyId="5" activeTab={activeTab} />);

    it('ao voltar para Visitas a equipe escolhida continua', async () => {
        open('VISITAS');
        await waitFor(() => expect(mockVisitsProps).toHaveBeenCalled());
        const props = mockVisitsProps.mock.calls.at(-1)![0] as { appliedFilters: any; currentFilters: any };
        expect(props.appliedFilters.responsibleTeamId).toEqual(['7']);
        expect(props.currentFilters.responsibleTeamId).toEqual(['7']);
        expect(saved('appliedOrdersFilters').responsibleTeamId).toEqual(['7']);
        expect(saved('advancedOrdersFilters').responsibleTeamId).toEqual(['7']);
    });

    it('a aba de OS mostra o filtro EQ.RESPONSAVEL e mantém a equipe', async () => {
        const view = open('OS');
        fireEvent.click(await screen.findByRole('button', { name: /^Filtros/ }));
        const panel = within(screen.getByRole('dialog', { name: 'Filtros' }));
        expect(panel.getByRole('button', { name: /^Eq\. responsável/ })).toBeInTheDocument();
        expect(panel.queryByRole('button', { name: /^Eq\. solicitante/ })).not.toBeInTheDocument();
        view.unmount();
        expect(saved('appliedOrdersFilters').responsibleTeamId).toEqual(['7']);
        expect(saved('advancedOrdersFilters').responsibleTeamId).toEqual(['7']);
    });

    it('a aba de OS aplica a equipe escolhida nas consultas', async () => {
        open('OS');
        await waitFor(() => expect(JSON.stringify(mockCalls.map(c => c.args))).toContain('"responsibleTeamId":["7"]'));
    });

    it('filtros ocultos para prestador continuam sendo limpos', async () => {
        open('VISITAS');
        await waitFor(() => expect(saved('appliedOrdersFilters').causeReasonId).toEqual([]));
    });
});
