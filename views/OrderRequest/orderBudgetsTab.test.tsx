import { render, screen } from '@testing-library/react';

const mockAllowed = new Set<string>();
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, {
        get: (_target, name: string) => () => (name.startsWith('subscribe') ? { unsubscribe: jest.fn() } : Promise.resolve(null)),
    }),
}));
jest.mock('../../services/ai/manusIntegrationService', () => ({ ManusIntegrationService: {} }));
jest.mock('../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({ canView: (key: string) => mockAllowed.has(key), canCreate: () => false, canEdit: () => false, canDelete: () => false }),
}));
jest.mock('../../hooks/useOrderFollow', () => ({ useOrderFollow: () => ({ isOrderFollowed: () => false, toggleFollow: jest.fn() }) }));
jest.mock('../../hooks/useVisitsTransportCost', () => ({ useVisitsTransportCost: () => [] }));
jest.mock('../../components/orderBudgets/OrderBudgetsSection', () => ({
    OrderBudgetsSection: ({ order }: { order: { id: string } }) => <p>{`orçamentos da OS ${order.id}`}</p>,
}));
jest.mock('../../components/orderRequests/OrderRequestCardDetail', () => ({ OrderCardDetail: () => null }));
jest.mock('../../components/orderRequests/OrderRequestMapComponent', () => ({ OrderMapComponent: () => null }));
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
    <OrderRequestView order={{ id: '9' } as Order} currentUser={{ id: '1' } as User} onBack={jest.fn()} activeTab={activeTab} onTabChange={jest.fn()} />,
);

beforeEach(() => {
    mockAllowed.clear();
    mockAllowed.add('orders_requests');
    jest.spyOn(console, 'log').mockImplementation(() => { });
});

describe('aba Orçamentos da OS', () => {
    it('aparece depois de Visitas para quem tem permissão', async () => {
        mockAllowed.add('orders_budgets');
        open('Orçamentos');
        expect(await screen.findByText('orçamentos da OS 9')).toBeInTheDocument();
        const tabs = screen.getAllByRole('button').map(b => b.textContent);
        expect(tabs.indexOf('Orçamentos')).toBe(tabs.indexOf('Visitas') + 1);
    });

    it('sem permissão não mostra a aba nem o conteúdo', async () => {
        open('Orçamentos');
        expect(await screen.findByRole('button', { name: 'Visitas' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Orçamentos' })).toBeNull();
        expect(screen.queryByText('orçamentos da OS 9')).toBeNull();
    });
});
