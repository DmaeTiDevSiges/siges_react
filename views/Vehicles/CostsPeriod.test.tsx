import { fireEvent, render, screen, waitFor } from '@testing-library/react';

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
        getRentalContractMonthlyValues: jest.fn().mockResolvedValue({}),
        getVehicleCostTypes: jest.fn().mockResolvedValue([]),
        getRentalExpenses: jest.fn().mockResolvedValue([]),
        getRentalUtilization: jest.fn(),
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
import { clearAnimatedNumberMemory } from '../../hooks/useAnimatedNumber';

// Valores lembrados entre montagens (memoryKey) não podem vazar de um teste para outro
beforeEach(() => clearAnimatedNumberMemory());
import { dataService } from '../../services/dataService';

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

describe('CostsPeriod — ociosidade registrada em visita', () => {
    it('lista a visita na Utilização, mostra o aluguel como apropriado e não pede novo registro', async () => {
        mockScope = { isRestricted: false, scopedCompanyId: null };
        mockCanEdit = true;
        const svc = dataService as unknown as Record<string, jest.Mock>;
        svc.getRentalSummary.mockResolvedValue([{ ...row(1, 'CLOSED'), contractId: '5', variableValue: 0, totalKm: 0, allocatedValue: 10330.98, idleValue: 0 }]);
        svc.getRentalUtilization.mockResolvedValue([
            { ovId: '2910', ovvId: '9', visitMask: '2910.1', visitStartAt: null, visitEndAt: null, kmInitial: 0, kmFinal: 0, kmDiff: 0, idleValue: 10330.98 },
        ]);
        renderIt();
        // Cartão e total da competência
        expect(await screen.findAllByText('R$ 10.330,98')).toHaveLength(2);
        expect(screen.queryByText(/Registre a/)).toBeNull();
        fireEvent.click(screen.getByText('Utilização'));
        expect(await screen.findByText('2910.1')).toBeInTheDocument();
        expect(screen.getByText(/Ociosidade — veículo parado no mês/)).toBeInTheDocument();
        // + linha da visita e total da utilização
        expect(screen.getAllByText('R$ 10.330,98')).toHaveLength(4);
    });
});

describe('CostsPeriod — carga', () => {
    it('busca o aluguel de todos os veículos em uma chamada, sem esperar as outras consultas', async () => {
        mockScope = { isRestricted: false, scopedCompanyId: null };
        const svc = dataService as unknown as Record<string, jest.Mock>;
        svc.getRentalSummary.mockResolvedValue([row(1, 'OPEN'), row(2, 'OPEN')]);
        svc.getRentalContractMonthlyValues.mockClear();
        svc.getRentalContractMonthlyValues.mockResolvedValue({ '1': 1234.5 });
        let release: (v: unknown[]) => void = () => {};
        svc.getVehiclesCompaniesInfo.mockReturnValueOnce(new Promise(resolve => { release = resolve; }));
        renderIt();
        await waitFor(() => expect(svc.getRentalContractMonthlyValues).toHaveBeenCalledTimes(1));
        expect(svc.getRentalContractMonthlyValues.mock.calls[0][0]).toEqual(['1', '2']);
        // Não mostra cartões com valores pela metade
        expect(screen.queryByText('Carro1')).toBeNull();
        release([]);
        expect(await screen.findByText('Carro1')).toBeInTheDocument();
        expect(screen.getAllByText('R$ 1.234,50').length).toBeGreaterThan(0);
    });
});

describe('CostsPeriod — competência guardada', () => {
    beforeEach(() => {
        mockScope = { isRestricted: false, scopedCompanyId: null };
        sessionStorage.clear();
    });

    it('reabre na competência guardada na sessão', async () => {
        sessionStorage.setItem('vehicles_costs_month', '2026-11');
        renderIt();
        await waitFor(() => expect(dataService.getRentalSummary).toHaveBeenLastCalledWith('2026-11-01'));
    });

    it('guarda a competência ao mudar de mês', async () => {
        sessionStorage.setItem('vehicles_costs_month', '2026-11');
        renderIt();
        await screen.findByText('Carro1');
        const prev = screen.getByTitle('Mês anterior') as HTMLButtonElement;
        await waitFor(() => expect(prev.disabled).toBe(false));
        fireEvent.click(prev);
        await waitFor(() => expect(sessionStorage.getItem('vehicles_costs_month')).toBe('2026-10'));
    });
});
