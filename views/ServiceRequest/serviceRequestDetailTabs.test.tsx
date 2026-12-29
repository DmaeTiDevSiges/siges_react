import { render, screen } from '@testing-library/react';

jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, {
        get: (_target, name: string) => () => (name.startsWith('subscribe') ? { unsubscribe: jest.fn() } : Promise.resolve([])),
    }),
}));
jest.mock('../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({ canView: () => true, canCreate: () => false, canEdit: () => false, canDelete: () => false }),
}));
jest.mock('../../hooks/useOrderFollow', () => ({ useOrderFollow: () => ({ isOrderFollowed: () => false, toggleFollow: jest.fn() }) }));
jest.mock('../../components/orderRequests/OrderRequestCardDetail', () => ({ OrderCardDetail: () => null }));
jest.mock('../../components/serviceRequests/ServiceRequestCardDetail', () => ({ ServiceRequestCardDetail: () => null }));
jest.mock('../../components/ordersVisits/OrderVisitCardListItem', () => ({ OrderVisitCardListItem: () => null }));
jest.mock('../../components/serviceRequests/modals/CloneServiceRequestModal', () => ({ CloneServiceRequestModal: () => null }));
jest.mock('../../components/reports/BatchVisitReportPDFButton', () => ({ BatchVisitReportPDFButton: () => null }));

import type { Order } from '../../types';
import { ServiceRequestDetail } from './ServiceRequestDetail';

it('SS: abas OS, Visitas e Histórico, sem Localização', async () => {
    render(<ServiceRequestDetail order={{ id: '9' } as Order} onBack={jest.fn()} activeTab="Histórico" onTabChange={jest.fn()} />);
    expect((await screen.findAllByRole('tab')).map(t => t.textContent)).toEqual(['OS', 'Visitas', 'Histórico']);
});
