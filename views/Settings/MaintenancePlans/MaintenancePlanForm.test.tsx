import { fireEvent, render, screen, within } from '@testing-library/react';

const mockData = {
    getAssetTypes: jest.fn(), getMaintenancePlanById: jest.fn(),
    getMaintenancePlanSections: jest.fn(), getMaintenancePlanSectionActivities: jest.fn(),
};
jest.mock('../../../services/dataService', () => ({ dataService: mockData }));
jest.mock('../../../services/core/supabase', () => ({ supabase: {} }));
jest.mock('../../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: false, hideValues: false }) }));
jest.mock('../../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: () => true, canEdit: () => true, loading: false }) }));
jest.mock('../../../components/reports/MaintenancePlanPDFButton', () => ({ MaintenancePlanPDFButton: () => null }));

import { MaintenancePlanForm } from './MaintenancePlanForm';

const activity = (id: string, description: string) => ({ id, activityId: id, activityDescription: description, description, isAvailable: true, isDeleted: false });
beforeEach(() => {
    mockData.getAssetTypes.mockResolvedValue([]);
    mockData.getMaintenancePlanById.mockResolvedValue({ id: '1', code: 'P1', description: 'Plano', isAvailable: true });
    mockData.getMaintenancePlanSections.mockResolvedValue([
        { id: '10', description: 'Filtragem', isAvailable: true, isDeleted: false },
        { id: '11', description: 'Elétrica', isAvailable: true, isDeleted: false },
    ]);
    mockData.getMaintenancePlanSectionActivities.mockImplementation(async (id: string) =>
        (id === '10' ? [activity('a', 'Trocar filtro'), activity('b', 'Limpar grade')] : []));
});
const open = async () => {
    render(<MaintenancePlanForm planId="1" onSave={() => {}} onCancel={() => {}} userId="1" />);
    await screen.findByDisplayValue('Filtragem');
};

it('seção: só sai depois de confirmar, e só a escolhida', async () => {
    await open();
    fireEvent.click(screen.getAllByRole('button', { name: 'Remover Seção' })[0]);
    const modal = within(screen.getByRole('dialog', { name: 'Remover seção' }));
    expect(modal.getByText(/A seção/).textContent).toBe('A seção Filtragem e suas 2 atividades sairão do plano. A mudança só vale depois de salvar.');
    expect(screen.getByDisplayValue('Filtragem')).toBeInTheDocument();
    fireEvent.click(modal.getByRole('button', { name: 'Remover' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByDisplayValue('Filtragem')).toBeNull();
    expect(screen.getByDisplayValue('Elétrica')).toBeInTheDocument();
});

it('seção: cancelar mantém', async () => {
    await open();
    fireEvent.click(screen.getAllByRole('button', { name: 'Remover Seção' })[1]);
    const modal = within(screen.getByRole('dialog', { name: 'Remover seção' }));
    expect(modal.getByText(/A seção/).textContent).toBe('A seção Elétrica sairá do plano. A mudança só vale depois de salvar.');
    fireEvent.click(modal.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByDisplayValue('Elétrica')).toBeInTheDocument();
});

it('atividade: só sai depois de confirmar', async () => {
    await open();
    fireEvent.click(screen.getAllByTitle('Remover Atividade')[1]);
    const modal = within(screen.getByRole('dialog', { name: 'Remover atividade' }));
    expect(modal.getByText('Limpar grade')).toBeInTheDocument();
    fireEvent.click(modal.getByRole('button', { name: 'Remover' }));
    expect(screen.queryByText('Limpar grade')).toBeNull();
    expect(screen.getByText('Trocar filtro')).toBeInTheDocument();
});
