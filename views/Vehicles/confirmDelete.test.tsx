import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockData: Record<string, jest.Mock> = {
    getVehicles: jest.fn(), deleteVehicle: jest.fn(),
    getRateContracts: jest.fn(), deleteRateContract: jest.fn(),
    getRentalContracts: jest.fn(), deleteRentalContract: jest.fn(),
    getRentalSummary: jest.fn(), getRentalContractMonthlyValues: jest.fn(), getRentalExpenses: jest.fn(), deleteRentalExpense: jest.fn(),
    getContractManagers: jest.fn(), removeContractManager: jest.fn(),
    removeVehicleOdometerPhoto: jest.fn(),
};
const mockToast = { success: jest.fn(), error: jest.fn(), warning: jest.fn() };
// Métodos que não importam aqui respondem lista vazia.
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, { get: (_target, name: string) => mockData[name] ?? (async () => []) }),
}));
jest.mock('../../features', () => ({ ...jest.requireActual('../../features'), isVehicleRentalEnabled: () => true }));
jest.mock('../../services/core/supabase', () => ({ supabase: {} }));
jest.mock('../../services/ai/odometerReadingService', () => ({ odometerReadingService: { readOdometer: jest.fn() } }));
jest.mock('../../services/orders/vehicleRentalService', () => ({ vehicleRentalService: { getMonthOdometerGaps: async () => ({}) } }));
jest.mock('../../components/reports/VehiclesCostsPDFButton', () => ({ VehiclesCostsPDFButton: () => null }));
jest.mock('../../components/reports/VehicleRentalSectionPDFButton', () => ({ VehicleRentalSectionPDFButton: () => null }));
jest.mock('../../components/reports/VehiclesCostsDocument', () => ({}));
jest.mock('../../hooks/useCompanyScope', () => ({ useCompanyScope: () => ({ isRestricted: false, scopedCompanyId: null }) }));
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { id: '1', companyId: '7' } }) }));
jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: false, hideValues: false }) }));
jest.mock('../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({ canView: () => true, canEdit: () => true, canCreate: () => true, canDelete: () => true, loading: false }),
}));
jest.mock('@react-pdf/renderer', () => ({ StyleSheet: { create: (styles: unknown) => styles }, Font: { register: () => {}, registerHyphenationCallback: () => {} } }));
jest.mock('sonner', () => ({ toast: mockToast }));

import type { Contract } from '../../types';
import { OdometerPhotoField } from '../../components/vehicles/OdometerPhotoField';
import { ContractDetails } from '../Contracts/ContractDetails';
import { CostsPeriod } from './CostsPeriod';
import { RateContractList } from './RateContractList';
import { RentalContractList } from './RentalContractList';
import { VehicleList } from './VehicleList';

beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockData.getVehicles.mockResolvedValue([{ id: '1', description: 'Strada', plates: 'AAA1111', companyId: '7', isAvailable: true }]);
    mockData.getRateContracts.mockResolvedValue([{ id: '2', vehicleId: '1', vehicleDescription: 'Strada', valueUnit: 2, startDate: '2026-01-01', isAvailable: true }]);
    mockData.getRentalContracts.mockResolvedValue([{ id: '3', vehicleId: '1', vehicleDescription: 'Strada', monthlyValue: 900, startDate: '2026-01-01', isAvailable: true }]);
    mockData.getRentalSummary.mockResolvedValue([{ vehicleId: 1, vehicleDescription: 'Strada', vehiclePlates: 'AAA1111', periodStatus: 'OPEN', variableValue: 100, contractId: null, totalKm: 10 }]);
    mockData.getRentalContractMonthlyValues.mockResolvedValue({});
    mockData.getRentalExpenses.mockResolvedValue([{ id: '4', costTypeId: '1', costTypeDescription: 'Pedágio', value: 15 }]);
    mockData.getContractManagers.mockResolvedValue([{ id: '5', managerId: '8', managerName: 'Gestor Um', role: 'viewer' }]);
});

const click = async (name: string | RegExp) => { fireEvent.click(await screen.findByRole('button', { name })); };
const cases = [
    { name: 'veículos', ui: () => <VehicleList />, remove: mockData.deleteVehicle, args: ['1'], item: /Strada/, dialog: 'Excluir Veículo', confirm: 'EXCLUIR', open: () => click('Excluir') },
    { name: 'contratos de R$/km', ui: () => <RateContractList />, remove: mockData.deleteRateContract, args: ['2'], item: /Strada/, dialog: 'Excluir Contrato', confirm: 'EXCLUIR', open: () => click('Excluir') },
    { name: 'contratos de aluguel', ui: () => <RentalContractList />, remove: mockData.deleteRentalContract, args: ['3'], item: /Strada/, dialog: 'Excluir Contrato', confirm: 'EXCLUIR', open: () => click('Excluir') },
    {
        name: 'despesas do mês', ui: () => <CostsPeriod selectedCompanyId={null} onCompanySelect={() => {}} />, remove: mockData.deleteRentalExpense, args: ['4'], item: 'Pedágio', dialog: 'Excluir despesa', confirm: 'EXCLUIR',
        open: async () => {
            fireEvent.click(await screen.findByTitle(/Lançar e detalhar despesas/));
            await click('Excluir despesa');
        },
    },
    {
        name: 'gestores do contrato', ui: () => <ContractDetails contract={{ id: '9', description: 'Contrato A' } as Contract} onEdit={() => {}} />, remove: mockData.removeContractManager, args: ['9', '8'], item: 'Gestor Um', dialog: 'Remover gestor', confirm: 'REMOVER',
        open: async () => {
            fireEvent.click(await screen.findByRole('tab', { name: /Gestores/ }));
            await click('Remover gestor Gestor Um');
        },
    },
    { name: 'foto do odômetro', ui: () => <OdometerPhotoField visitVehicleId="6" type="initial" path="https://r2" name="a.webp" isEditable />, remove: mockData.removeVehicleOdometerPhoto, args: ['6', 'initial'], item: /odômetro inicial/, dialog: 'Excluir foto', confirm: 'EXCLUIR', open: () => click('Excluir foto do odômetro inicial') },
];

describe.each(cases)('$name', ({ ui, remove, args, item, dialog, confirm, open }) => {
    const openDialog = async () => {
        render(<QueryClientProvider client={new QueryClient()}>{ui()}</QueryClientProvider>);
        await open();
        return within(screen.getByRole('dialog', { name: dialog }));
    };

    it('mostra o item e só exclui depois de confirmar', async () => {
        remove.mockResolvedValue(undefined);
        const modal = await openDialog();
        expect(modal.getByText(item)).toBeInTheDocument();
        expect(remove).not.toHaveBeenCalled();
        fireEvent.click(modal.getByRole('button', { name: confirm }));
        await waitFor(() => expect(remove).toHaveBeenCalledWith(...args));
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        expect(mockToast.error).not.toHaveBeenCalled();
    });

    it('cancelar não exclui', async () => {
        const modal = await openDialog();
        fireEvent.click(modal.getByRole('button', { name: 'CANCELAR' }));
        expect(remove).not.toHaveBeenCalled();
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('na falha avisa e mantém a janela aberta', async () => {
        remove.mockRejectedValue(new Error('sem rede'));
        const modal = await openDialog();
        fireEvent.click(modal.getByRole('button', { name: confirm }));
        await waitFor(() => expect(mockToast.error).toHaveBeenCalledTimes(1));
        expect(screen.getByRole('dialog', { name: dialog })).toBeInTheDocument();
    });
});
