import { fireEvent, render, screen } from '@testing-library/react';

jest.mock('../../../services/dataService', () => ({ dataService: {} }));
jest.mock('../../Departments/DepartmentsList', () => ({ DepartmentsList: () => <div>lista de departamentos</div> }));
jest.mock('../../Users/UsersList', () => ({ UsersList: () => null }));
jest.mock('../../Users/ProfilesList', () => ({ ProfilesList: () => null }));
jest.mock('../../Contracts/ContractsList', () => ({ ContractsList: () => null }));
jest.mock('./CompanyJobsList', () => ({
    CompanyJobsList: ({ companyId }: { companyId?: string }) => <div>cargos da empresa {companyId}</div>,
}));

import { CompanyDetails } from './CompanyDetails';
import type { Company } from '../../../types';

const company = { id: '7', name: 'Empresa A', code: 'EMPA' } as Company;
const renderDetails = (canManageJobs?: boolean) =>
    render(<CompanyDetails company={company} onEdit={() => {}} canManageJobs={canManageJobs} />);

beforeEach(() => localStorage.clear());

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
