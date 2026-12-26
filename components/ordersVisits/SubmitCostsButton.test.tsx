import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

let mockOnline = true;
const mockSubmit = jest.fn();
jest.mock('../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isConnected: mockOnline }) }));
jest.mock('../../services/dataService', () => ({ dataService: { submitVisitCosts: (...a: any[]) => mockSubmit(...a) } }));

import { SubmitCostsButton } from './SubmitCostsButton';

const setup = () => {
    const onSubmitted = jest.fn();
    const openVisit = jest.fn();
    render(
        <div onClick={openVisit}>
            <SubmitCostsButton visit={{ id: '9', servicesValue: 160, vehiclesValue: 287.46 }} userId="3" onSubmitted={onSubmitted} />
        </div>,
    );
    return { onSubmitted, openVisit };
};
const icon = () => screen.getByRole('button', { name: 'Enviar para análise' });

beforeEach(() => {
    mockOnline = true;
    mockSubmit.mockReset().mockResolvedValue(true);
});

it('só envia depois de confirmar, sem abrir a visita', async () => {
    const { onSubmitted, openVisit } = setup();
    await userEvent.click(icon());
    const values = screen.getAllByRole('definition').map(d => d.textContent!.replace(/\s/g, ' '));
    expect(values).toEqual(['R$ 160,00', 'R$ 0,00', 'R$ 287,46', 'R$ 447,46']);
    expect(mockSubmit).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(onSubmitted).toHaveBeenCalledTimes(1));
    expect(mockSubmit).toHaveBeenCalledWith('9', '3');
    expect(screen.queryByRole('button', { name: 'Confirmar' })).toBeNull();
    expect(openVisit).not.toHaveBeenCalled();
});

it('cancelar não envia', async () => {
    setup();
    await userEvent.click(icon());
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(mockSubmit).not.toHaveBeenCalled();
});

it('erro no envio: avisa, não recarrega a lista e mantém o modal', async () => {
    const alertSpy = jest.spyOn(window, 'alert').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockSubmit.mockRejectedValue(new Error('sem acesso'));
    const { onSubmitted } = setup();
    await userEvent.click(icon());
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Erro ao enviar custos: sem acesso'));
    expect(onSubmitted).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Confirmar' })).toBeEnabled();
});

it('sem internet o ícone fica desabilitado', () => {
    mockOnline = false;
    setup();
    expect(icon()).toBeDisabled();
});
