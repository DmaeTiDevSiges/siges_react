import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockData = {
    getUnitDocumentTypes: jest.fn(),
    createUnitDocumentType: jest.fn(),
    updateUnitDocumentType: jest.fn(),
    deleteUnitDocumentType: jest.fn(),
};
let mockAllowed: string[] = [];
const mockToastError = jest.fn();

jest.mock('../../../services/dataService', () => ({ dataService: mockData }));
jest.mock('../../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({
        canView: () => mockAllowed.includes('view'),
        canCreate: () => mockAllowed.includes('create'),
        canEdit: () => mockAllowed.includes('edit'),
        canDelete: () => mockAllowed.includes('delete'),
    }),
}));
jest.mock('sonner', () => ({ toast: { error: (m: string) => mockToastError(m), success: jest.fn() } }));

import { UnitDocumentTypesList } from './UnitDocumentTypesList';

const open = () => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <UnitDocumentTypesList />
    </QueryClientProvider>,
);

beforeEach(() => {
    jest.clearAllMocks();
    mockAllowed = ['view'];
    mockData.getUnitDocumentTypes.mockResolvedValue([{ id: '1', description: 'Laudo', isDeleted: false }]);
    mockData.createUnitDocumentType.mockResolvedValue(undefined);
    mockData.updateUnitDocumentType.mockResolvedValue(undefined);
    mockData.deleteUnitDocumentType.mockResolvedValue(undefined);
});

describe('UnitDocumentTypesList', () => {
    it('lista os tipos sem botões de alteração para quem só vê', async () => {
        open();
        expect(await screen.findByText('Laudo')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Adicionar' })).toBeNull();
        expect(screen.queryByRole('button', { name: 'Editar' })).toBeNull();
        expect(screen.queryByRole('button', { name: 'Excluir' })).toBeNull();
    });

    it('sem permissão de ver não consulta', () => {
        mockAllowed = [];
        open();
        expect(screen.getByText('Sem permissão para ver os tipos de documento.')).toBeInTheDocument();
        expect(mockData.getUnitDocumentTypes).not.toHaveBeenCalled();
    });

    it('salva a descrição sem espaços nas pontas e não salva vazio', async () => {
        mockAllowed = ['view', 'create'];
        open();
        fireEvent.click(await screen.findByRole('button', { name: 'Adicionar' }));
        fireEvent.change(screen.getByLabelText(/Descrição/), { target: { value: '   ' } });
        fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
        expect(mockData.createUnitDocumentType).not.toHaveBeenCalled();

        fireEvent.change(screen.getByLabelText(/Descrição/), { target: { value: '  Memorial ' } });
        fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
        await waitFor(() => expect(mockData.createUnitDocumentType).toHaveBeenCalledWith('Memorial'));
    });

    it('edita o tipo escolhido', async () => {
        mockAllowed = ['view', 'edit'];
        open();
        fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
        fireEvent.change(screen.getByLabelText(/Descrição/), { target: { value: 'Laudo técnico' } });
        fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
        await waitFor(() => expect(mockData.updateUnitDocumentType).toHaveBeenCalledWith('1', 'Laudo técnico'));
    });

    it('exclui após confirmar e mostra o erro do serviço', async () => {
        mockAllowed = ['view', 'delete'];
        mockData.deleteUnitDocumentType.mockRejectedValue(new Error('Nada foi alterado'));
        open();
        fireEvent.click(await screen.findByRole('button', { name: 'Excluir' }));
        fireEvent.click(screen.getByRole('button', { name: 'EXCLUIR' }));
        await waitFor(() => expect(mockData.deleteUnitDocumentType).toHaveBeenCalledWith('1'));
        await waitFor(() => expect(mockToastError).toHaveBeenCalledWith('Nada foi alterado'));
    });
});
