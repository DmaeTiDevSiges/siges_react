import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockToast = { error: jest.fn() };
jest.mock('sonner', () => ({ toast: mockToast }));
jest.mock('../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: false, hideValues: false }) }));

import { useConfirmDelete, type DeleteRequest } from './useConfirmDelete';

const onConfirm = jest.fn();
const Host = ({ errorMessage = 'Erro ao excluir' }: Partial<DeleteRequest>) => {
    const { askDelete, confirmDeleteModal } = useConfirmDelete();
    return (
        <>
            <button onClick={() => askDelete({ title: 'Excluir empresa', description: 'A empresa X será excluída.', onConfirm, errorMessage })}>abrir</button>
            {confirmDeleteModal}
        </>
    );
};
const open = () => fireEvent.click(screen.getByText('abrir'));
beforeEach(() => jest.resetAllMocks());

it('só exclui depois de confirmar, e fecha', async () => {
    onConfirm.mockResolvedValue(undefined);
    render(<Host />);
    open();
    expect(screen.getByRole('dialog', { name: 'Excluir empresa' })).toHaveTextContent('A empresa X será excluída.');
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(onConfirm).toHaveBeenCalledTimes(1);
});

it('cancelar não exclui', () => {
    render(<Host />);
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onConfirm).not.toHaveBeenCalled();
});

it('falha mostra o motivo e mantém a janela aberta', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    onConfirm.mockRejectedValue(new Error('Equipe tem usuários'));
    render(<Host errorMessage={error => (error as Error).message} />);
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith('Equipe tem usuários'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
});
