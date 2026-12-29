import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockAllowed = new Set<string>();
const mockLists: Record<string, unknown[]> = {};
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, {
        get: (_target, name: string) => () => (name.startsWith('subscribe') ? { unsubscribe: jest.fn() } : Promise.resolve(mockLists[name] ?? null)),
    }),
}));
jest.mock('../../services/ai/manusIntegrationService', () => ({ ManusIntegrationService: {} }));
jest.mock('../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({ canView: (key: string) => mockAllowed.has(key), canCreate: () => false, canEdit: () => false, canDelete: () => false }),
}));
jest.mock('../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isConnected: true }) }));
jest.mock('../../hooks/useOrderFollow', () => ({ useOrderFollow: () => ({ isOrderFollowed: () => false, toggleFollow: jest.fn() }) }));
jest.mock('../../components/orderBudgets/OrderBudgetsSection', () => ({
    OrderBudgetsSection: ({ order }: { order: { id: string } }) => <p>{`orçamentos da OS ${order.id}`}</p>,
}));
jest.mock('../../components/orderRequests/OrderRequestCardDetail', () => ({ OrderCardDetail: () => null }));
jest.mock('../../components/serviceRequests/ServiceRequestCardDetail', () => ({ ServiceRequestCardDetail: () => null }));
jest.mock('../../components/orderRequests/modals/CancelOrderModal', () => ({ CancelOrderModal: () => null }));
jest.mock('../../components/ordersVisits/OrderVisitCardListItem', () => ({ OrderVisitCardListItem: () => null }));
jest.mock('../../components/ordersVisits/ManusVisitCard', () => ({ ManusVisitCard: () => null }));
jest.mock('../../components/ordersVisits/ManusImageSelectionModal', () => ({ ManusImageSelectionModal: () => null }));
jest.mock('../../components/ordersVisits/TransferVisitModal', () => ({ TransferVisitModal: () => null }));
jest.mock('../../components/ordersVisits/ordersVisitsAssets/OrderVisitAssetCardListItem', () => ({ OrderVisitAssetCardListItem: () => null }));
jest.mock('../../components/reports/BatchVisitReportPDFButton', () => ({ BatchVisitReportPDFButton: () => null }));
jest.mock('../../components/ai/AIContextualBar', () => ({ AIContextualBar: () => null }));
jest.mock('../OrderVisit/OrderVisitAsset/OrderVisitAssetReport', () => ({ OrderVisitAssetReport: () => null }));
jest.mock('./OrderAssetAlerts', () => ({ OrderAssetAlerts: () => null }));

import type { Order, User } from '../../types';
import { OrderRequestView } from './OrderRequestView';

const open = (activeTab: string) => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <OrderRequestView order={{ id: '9' } as Order} currentUser={{ id: '1' } as User} onBack={jest.fn()} activeTab={activeTab} onTabChange={jest.fn()} />
    </QueryClientProvider>,
);

beforeEach(() => {
    mockAllowed.clear();
    for (const name of Object.keys(mockLists)) delete mockLists[name];
    mockAllowed.add('orders_requests');
    jest.spyOn(console, 'log').mockImplementation(() => { });
});

describe('aba Orçamentos da OS', () => {
    it('aparece depois de Visitas para quem tem permissão', async () => {
        mockAllowed.add('orders_budgets');
        open('Orçamentos');
        expect(await screen.findByText('orçamentos da OS 9')).toBeInTheDocument();
        const tabs = screen.getAllByRole('tab').map(b => b.textContent);
        expect(tabs.indexOf('Orçamentos')).toBe(tabs.indexOf('Visitas') + 1);
    });

    it('sem permissão não mostra a aba nem o conteúdo', async () => {
        open('Orçamentos');
        expect(await screen.findByRole('tab', { name: 'Visitas' })).toBeInTheDocument();
        expect(screen.queryByRole('tab', { name: /Orçamentos/ })).toBeNull();
        expect(screen.queryByText('orçamentos da OS 9')).toBeNull();
    });
});

describe('contagens nas abas da OS', () => {
    const values = { services: 10, materials: 0, vehicles: 0 };
    beforeEach(() => {
        mockLists.getVisitsByOrderId = [{ id: '1' }, { id: '2' }];
        mockLists.getAlertsByOrderId = ['5'];
        mockLists.getOrderBudgets = [{ id: '1', status: 'waiting', initial: values, final: null }, { id: '2', status: 'draft', initial: values, final: null }];
    });

    it('visitas, alertas e só os orçamentos em análise', async () => {
        mockAllowed.add('orders_budgets');
        open('SS');
        expect(await screen.findByRole('tab', { name: 'Visitas (2)' })).toBeInTheDocument();
        expect(await screen.findByRole('tab', { name: 'Alertas (1)' })).toBeInTheDocument();
        expect(await screen.findByRole('tab', { name: 'Orçamentos (1 em análise)' })).toBeInTheDocument();
    });

    it('com a aba Visitas aberta, a contagem vem da própria lista', async () => {
        open('Visitas');
        expect(await screen.findByRole('tab', { name: 'Visitas (2)' })).toBeInTheDocument();
    });
});

it('OS: não tem a aba Localização; o mapa abre pelo marcador do cartão', async () => {
    open('SS');
    expect(await screen.findByRole('tab', { name: 'SS' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Localização' })).toBeNull();
});
