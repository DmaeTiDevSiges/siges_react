import React from 'react';
import { render, screen } from '@testing-library/react';
import { OrderVisitFinancialDetail } from './OrderVisitFinancialDetail';

let mockCanCosts = true;
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: () => mockCanCosts }) }));
jest.mock('../../features', () => ({
    isFinancialApprovalEnabled: () => true,
    isVehicleRentalEnabled: () => false,
    VISIT_COSTS_STATUS_CONFIG: {},
}));
jest.mock('../../services/dataService', () => ({ dataService: {} }));

const visit = { id: '1', ovProcessingId: 5, ovCostsStatus: 'pending', totalValue: 10 } as any;

describe('OrderVisitFinancialDetail - permissão de custos', () => {
    it.each([[true, 1], [false, 0]])('com permissão %s: botões de envio = %s', (can, count) => {
        mockCanCosts = can;
        render(<OrderVisitFinancialDetail visit={visit} />);
        expect(screen.queryAllByRole('button', { name: /enviar para aprovação/i })).toHaveLength(count);
    });
});
