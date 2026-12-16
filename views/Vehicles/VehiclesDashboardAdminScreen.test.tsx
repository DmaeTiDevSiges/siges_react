import { render, screen } from '@testing-library/react';

let mockRestricted = false;
let mockDenied: string[] = [];
jest.mock('../../features', () => ({ isVehicleRentalEnabled: () => true }));
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: (k: string) => !mockDenied.includes(k), loading: false }) }));
jest.mock('../../hooks/useCompanyScope', () => ({
    ...jest.requireActual('../../hooks/useCompanyScope'),
    useCompanyScope: () => ({ isRestricted: mockRestricted, scopedCompanyId: mockRestricted ? '8' : null }),
}));
jest.mock('./CostsPeriod', () => ({ CostsPeriod: () => <div>conteudo-custos</div> }));
jest.mock('./RentalContractList', () => ({ RentalContractList: () => <div>conteudo-contratos</div> }));
jest.mock('./VehicleList', () => ({ VehicleList: () => <div>conteudo-veiculos</div> }));

import { VehiclesDashboardAdminScreen } from './VehiclesDashboardAdminScreen';

describe('VehiclesDashboardAdminScreen', () => {
    beforeEach(() => { mockDenied = []; });

    it('empresa 1 vê as três abas', () => {
        mockRestricted = false;
        render(<VehiclesDashboardAdminScreen />);
        expect(screen.getByText('Custos Mensais')).toBeTruthy();
        expect(screen.getByText('Contratos')).toBeTruthy();
        expect(screen.getByText('Veículos')).toBeTruthy();
    });

    it('usuário restrito vê só Custos Mensais', () => {
        mockRestricted = true;
        render(<VehiclesDashboardAdminScreen />);
        expect(screen.getByText('Custos Mensais')).toBeTruthy();
        expect(screen.queryByText('Contratos')).toBeNull();
        expect(screen.queryByText('Veículos')).toBeNull();
    });

    it('usuário restrito com aba inicial oculta cai em Custos e não monta a oculta', () => {
        mockRestricted = true;
        render(<VehiclesDashboardAdminScreen initialTab="vehicles" />);
        expect(screen.getByText('conteudo-custos')).toBeTruthy();
        expect(screen.queryByText('conteudo-veiculos')).toBeNull();
    });

    it('sem dashboard_vehicles_costs_periods a guia Custos Mensais some e o conteúdo não monta', () => {
        mockRestricted = false;
        mockDenied = ['dashboard_vehicles_costs_periods'];
        render(<VehiclesDashboardAdminScreen />);
        expect(screen.queryByText('Custos Mensais')).toBeNull();
        expect(screen.queryByText('conteudo-custos')).toBeNull();
        expect(screen.getByText('Contratos')).toBeTruthy();
    });

    it('restrito sem permissão de Custos Mensais fica sem nenhuma guia (acesso negado)', () => {
        mockRestricted = true;
        mockDenied = ['dashboard_vehicles_costs_periods'];
        render(<VehiclesDashboardAdminScreen />);
        expect(screen.queryByText('conteudo-custos')).toBeNull();
        expect(screen.getByText(/nenhuma guia/i)).toBeTruthy();
    });
});
