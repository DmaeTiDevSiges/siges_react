import { render, screen } from '@testing-library/react';

jest.mock('../../services/dataService', () => ({
    dataService: {
        getVehicles: jest.fn().mockResolvedValue([
            { id: '1', description: 'Strada', plates: 'AAA1111', companyId: '7', isAvailable: true },
            { id: '2', description: 'Saveiro', plates: 'BBB2222', companyId: '8', isAvailable: true },
        ]),
        getVehiclesCompaniesInfo: jest.fn().mockResolvedValue([
            { companyId: '7', companyName: 'Empresa A' },
            { companyId: '8', companyName: 'Empresa B' },
        ]),
    },
}));
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: () => true, loading: false }) }));
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { companyId: '8' } }) }));
jest.mock('./VehicleForm', () => ({ VehicleForm: () => null }));
jest.mock('../../components/ui/CompanyAvatar', () => ({ CompanyAvatar: () => <span data-testid="avatar-empresa" /> }));

import { VehicleList } from './VehicleList';

describe('VehicleList', () => {
    it('com empresa fixa lista só os veículos dela, sem o filtro por empresa', async () => {
        render(<VehicleList companyId="7" />);
        expect(await screen.findByText('Strada')).toBeTruthy();
        expect(screen.queryByText('Saveiro')).toBeNull();
        expect(screen.queryByText('Todas')).toBeNull();
        expect(screen.queryByTestId('avatar-empresa')).toBeNull();
    });

    it('sem empresa fixa continua listando todas, com o filtro', async () => {
        render(<VehicleList />);
        expect(await screen.findByText('Strada')).toBeTruthy();
        expect(screen.getByText('Saveiro')).toBeTruthy();
        expect(screen.getByText('Todas')).toBeTruthy();
        expect((await screen.findAllByTestId('avatar-empresa')).length).toBeGreaterThan(0);
    });
});
