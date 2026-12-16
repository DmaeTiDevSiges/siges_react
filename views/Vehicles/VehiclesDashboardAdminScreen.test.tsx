import { render, screen } from '@testing-library/react';

let mockRestricted = false;
jest.mock('../../features', () => ({ isVehicleRentalEnabled: () => true }));
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: () => true, loading: false }) }));
jest.mock('../../hooks/useCompanyScope', () => ({
    ...jest.requireActual('../../hooks/useCompanyScope'),
    useCompanyScope: () => ({ isRestricted: mockRestricted, scopedCompanyId: mockRestricted ? '8' : null }),
}));
jest.mock('./CostsPeriod', () => ({ CostsPeriod: () => <div>conteudo-custos</div> }));
jest.mock('./RentalContractList', () => ({ RentalContractList: () => <div>conteudo-contratos</div> }));
jest.mock('./VehicleList', () => ({ VehicleList: () => <div>conteudo-veiculos</div> }));

import { VehiclesDashboardAdminScreen } from './VehiclesDashboardAdminScreen';

describe('VehiclesDashboardAdminScreen', () => {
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
});
