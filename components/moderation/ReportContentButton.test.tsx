import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { UiVersionProvider } from '../../contexts/UiVersionContext';
import { ReportContentButton } from './ReportContentButton';

jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }));

const setup = (onReport: jest.Mock) => {
    render(<UiVersionProvider><ReportContentButton subject="mensagem de Ana" onReport={onReport} /></UiVersionProvider>);
    return userEvent.setup();
};
const open = (user: ReturnType<typeof userEvent.setup>) =>
    user.click(screen.getByRole('button', { name: 'Denunciar mensagem de Ana' }));
const submit = () => screen.getByRole('button', { name: 'Enviar denúncia' });

beforeEach(() => jest.clearAllMocks());

it('só envia depois de escolher o motivo', async () => {
    const onReport = jest.fn().mockResolvedValue(true);
    const user = setup(onReport);
    await open(user);
    expect(submit()).toBeDisabled();
    await user.click(screen.getByRole('radio', { name: 'Violência ou ameaça' }));
    await user.type(screen.getByLabelText('Comentário (opcional)'), 'ameaçou');
    await user.click(submit());
    expect(onReport).toHaveBeenCalledWith('VIOLENCE', 'ameaçou');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalled();
});

it('denúncia repetida avisa e fecha', async () => {
    const user = setup(jest.fn().mockResolvedValue(false));
    await open(user);
    await user.click(screen.getByRole('radio', { name: 'Outro' }));
    await user.click(submit());
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith('Você já denunciou este conteúdo.'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('falha mantém a janela e o que foi preenchido', async () => {
    const user = setup(jest.fn().mockRejectedValue(new Error('Sem conexão.')));
    await open(user);
    await user.click(screen.getByRole('radio', { name: 'Sexual' }));
    await user.type(screen.getByLabelText('Comentário (opcional)'), 'texto');
    await user.click(submit());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Sem conexão.'));
    expect(screen.getByRole('radio', { name: 'Sexual' })).toBeChecked();
    expect(screen.getByLabelText('Comentário (opcional)')).toHaveValue('texto');
    expect(submit()).toBeEnabled();
});
