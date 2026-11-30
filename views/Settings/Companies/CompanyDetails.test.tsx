import { fireEvent, render, screen } from '@testing-library/react';

jest.mock('../../../services/dataService', () => ({ dataService: {} }));
jest.mock('../../Departments/DepartmentsList', () => ({ DepartmentsList: () => <div>lista de departamentos</div> }));
jest.mock('../../Users/UsersList', () => ({ UsersList: () => null }));
jest.mock('../../Users/ProfilesList', () => ({ ProfilesList: () => null }));
jest.mock('../../Contracts/ContractsList', () => ({ ContractsList: () => null }));
jest.mock('./CompanyJobsList', () => ({
    CompanyJobsList: ({ companyId }: { companyId?: string }) => <div>cargos da empresa {companyId}</div>,
}));
jest.mock('../../Vehicles/VehicleList', () => ({
    VehicleList: ({ companyId }: { companyId?: string }) => <div>veículos da empresa {companyId}</div>,
}));
let canManageVehicles = true;
let vehiclesEnabled = true;
jest.mock('../../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({ canView: () => canManageVehicles, loading: false }),
}));
jest.mock('../../../features', () => ({ isVehicleRentalEnabled: () => vehiclesEnabled }));

import { CompanyDetails } from './CompanyDetails';
import type { Company } from '../../../types';

const company = { id: '7', name: 'Empresa A', code: 'EMPA' } as Company;
const renderDetails = (canManageJobs?: boolean) =>
    render(<CompanyDetails company={company} onEdit={() => {}} canManageJobs={canManageJobs} />);

beforeEach(() => {
    localStorage.clear();
    canManageVehicles = true;
    vehiclesEnabled = true;
});

describe('CompanyDetails: aba Cargos', () => {
    it('super admin vê a aba e os cargos da empresa aberta', () => {
        renderDetails(true);
        fireEvent.click(screen.getByText('Cargos'));
        expect(screen.getByText('cargos da empresa 7')).toBeTruthy();
    });

    it('quem não pode cadastrar cargos não vê a aba', () => {
        renderDetails(false);
        expect(screen.queryByText('Cargos')).toBeNull();
    });

    it('aba Cargos lembrada no aparelho volta para Departamentos sem a permissão', () => {
        localStorage.setItem('activeTab_7', 'Cargos');
        renderDetails(false);
        expect(screen.getByText('lista de departamentos')).toBeTruthy();
        expect(screen.queryByText('cargos da empresa 7')).toBeNull();
    });
});

describe('CompanyDetails: aba Veículos', () => {
    it('lista os veículos da empresa aberta', () => {
        renderDetails();
        fireEvent.click(screen.getByText('Veículos'));
        expect(screen.getByText('veículos da empresa 7')).toBeTruthy();
    });

    it('sem a permissão de veículos a aba não aparece', () => {
        canManageVehicles = false;
        renderDetails();
        expect(screen.queryByText('Veículos')).toBeNull();
    });

    it('com o recurso de transportes desligado a aba não aparece', () => {
        vehiclesEnabled = false;
        renderDetails();
        expect(screen.queryByText('Veículos')).toBeNull();
    });
});
