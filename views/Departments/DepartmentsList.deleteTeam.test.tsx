import { fireEvent, render, screen, within } from '@testing-library/react';

const mockData = {
    getDepartmentsByCompany: jest.fn(async () => [{ id: '1', name: 'Manutenção', companyId: '7', status: 'active' }]),
    getTeams: jest.fn(async () => [{ id: '3', name: 'Equipe 03', departmentId: '1', companyId: '7', status: 'active' }]),
};
jest.mock('../../services/dataService', () => ({ dataService: mockData }));
jest.mock('../../services/core/supabase', () => ({ supabase: {} }));
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { id: '1' } }) }));
jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: false, hideValues: false }) }));
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: () => true, canEdit: () => true, canCreate: () => true, canDelete: () => true }) }));

import { DepartmentsList } from './DepartmentsList';

const onDeleteTeam = jest.fn();
const open = async () => {
    localStorage.setItem('dept_expanded_teams_7', JSON.stringify(['1']));
    render(<DepartmentsList companyId="7" onDeleteTeam={onDeleteTeam} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remover equipe' }));
    return within(screen.getByRole('dialog', { name: 'Remover equipe' }));
};
beforeEach(() => onDeleteTeam.mockClear());

it('equipe: só exclui depois de confirmar', async () => {
    const modal = await open();
    expect(modal.getByText('Equipe 03')).toBeInTheDocument();
    expect(onDeleteTeam).not.toHaveBeenCalled();
    fireEvent.click(modal.getByRole('button', { name: 'Remover' }));
    expect(onDeleteTeam).toHaveBeenCalledWith('3');
    expect(screen.queryByRole('dialog')).toBeNull();
});

it('equipe: cancelar não exclui', async () => {
    const modal = await open();
    fireEvent.click(modal.getByRole('button', { name: 'Cancelar' }));
    expect(onDeleteTeam).not.toHaveBeenCalled();
});
