import { render, screen } from '@testing-library/react';

let mockScope: { isRestricted: boolean; scopedCompanyId: string | null } = { isRestricted: false, scopedCompanyId: null };
let mockCanEdit = true;

const row = (id: number, status: string) => ({
    vehicleId: id, vehicleDescription: `Carro${id}`, vehiclePlates: `PL${id}`, periodStatus: status,
    variableValue: 100, contractId: null, totalKm: 10,
});

jest.mock('../../services/dataService', () => ({
    dataService: {
        getRentalSummary: jest.fn().mockResolvedValue([row(1, 'ALLOCATED'), row(2, 'CLOSED'), row(3, 'OPEN')]),
        getVehiclesCompaniesInfo: jest.fn().mockResolvedValue([
            { vehicleId: '1', companyId: '8', companyName: 'Empresa B' },
            { vehicleId: '2', companyId: '7', companyName: 'Empresa A' },
            { vehicleId: '3', companyId: '8', companyName: 'Empresa B' },
        ]),
        getRateContractRatesForMonth: jest.fn().mockResolvedValue([]),
        getRentalContractInfo: jest.fn().mockResolvedValue(null),
        getVehicleCostTypes: jest.fn().mockResolvedValue([]),
        getRentalExpenses: jest.fn().mockResolvedValue([]),
    },
}));
jest.mock('../../services/orders/vehicleRentalService', () => ({
    vehicleRentalService: { getMonthOdometerGaps: jest.fn().mockResolvedValue({}) },
}));
jest.mock('../../components/reports/VehiclesCostsPDFButton', () => ({ VehiclesCostsPDFButton: () => null }));
jest.mock('../../components/reports/VehicleRentalSectionPDFButton', () => ({ VehicleRentalSectionPDFButton: () => null }));
jest.mock('../../components/reports/VehiclesCostsDocument', () => ({}));
jest.mock('../../hooks/useCompanyScope', () => ({ useCompanyScope: () => mockScope }));
jest.mock('../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({ canView: () => true, canEdit: () => mockCanEdit, canCreate: () => mockCanEdit, canDelete: () => mockCanEdit, loading: false }),
}));
jest.mock('../../components/ui/CompanyAvatar', () => ({ CompanyAvatar: ({ name }: { name: string }) => <span data-testid="avatar">{name}</span> }));

import { CostsPeriod } from './CostsPeriod';

const renderIt = () => render(<CostsPeriod selectedCompanyId={null} onCompanySelect={() => {}} />);

describe('CostsPeriod — escopo por empresa', () => {
    it('empresa 1 vê todos os veículos, o filtro de empresas e as ações', async () => {
        mockScope = { isRestricted: false, scopedCompanyId: null };
        mockCanEdit = true;
        renderIt();
        expect(await screen.findByText('Carro1')).toBeTruthy();
        expect(screen.getByText('Carro2')).toBeTruthy();
        expect(screen.getByText('Todas')).toBeTruthy();
        expect(screen.getAllByTestId('avatar').length).toBeGreaterThan(0);
        expect(screen.getByText('Estornar')).toBeTruthy();
    });

    it('usuário restrito só vê a própria empresa, sem filtro e sem ações de escrita', async () => {
        mockScope = { isRestricted: true, scopedCompanyId: '8' };
        mockCanEdit = false;
        renderIt();
        expect(await screen.findByText('Carro1')).toBeTruthy();
        expect(screen.queryByText('Carro2')).toBeNull();
        expect(screen.queryByText('Todas')).toBeNull();
        // nenhum avatar de empresa (barra ou cartões)
        expect(screen.queryAllByTestId('avatar')).toHaveLength(0);
        expect(screen.queryByTitle(/Empresa/)).toBeNull();
        expect(screen.queryByText('Estornar')).toBeNull();
        expect(screen.queryByText('Reabrir')).toBeNull();
        expect(screen.queryByText('Fechar Competência')).toBeNull();
        expect(screen.queryByText('Confirmar Apropriação')).toBeNull();
    });
});
