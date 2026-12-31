import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UiVersionProvider } from '../../contexts/UiVersionContext';
import { AIVisitAssistantTab } from './AIVisitAssistantTab';

const mockSend = jest.fn();
const mockReport = jest.fn();
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { id: '1', uuid: 'u' } }) }));
jest.mock('../../services/dataService', () => ({
    dataService: {
        getActiveOrderVisit: async () => ({ id: '8' }),
        getOrderVisitTeam: async () => [],
        getOrderVisitAssets: async () => [],
        getOrderVisitVehicles: async () => [],
        getOrderVisitServices: async () => [],
        reportAiAnswer: (...a: unknown[]) => mockReport(...a),
    },
}));
jest.mock('../../services/ai/aiVisitAssistantService', () => ({
    aiVisitAssistantService: {
        buildContextWithManuals: async () => ({}),
        getSuggestions: () => [],
        sendMessage: (...a: unknown[]) => mockSend(...a),
    },
}));

const ask = async () => {
    const user = userEvent.setup();
    render(<UiVersionProvider><AIVisitAssistantTab visitId="8" /></UiVersionProvider>);
    await user.type(await screen.findByLabelText('Pergunte sobre a visita...'), 'oi');
    await user.click(screen.getByRole('button', { name: 'Enviar mensagem' }));
    return user;
};

it('denuncia a resposta, e não a pergunta', async () => {
    mockSend.mockResolvedValue('resposta ruim');
    mockReport.mockResolvedValue(true);
    const user = await ask();
    await screen.findByText('resposta ruim');
    await user.click(screen.getByRole('button', { name: /^Denunciar/ }));
    await user.click(screen.getByRole('radio', { name: 'Outro' }));
    await user.click(screen.getByRole('button', { name: 'Enviar denúncia' }));
    expect(mockReport).toHaveBeenCalledWith('8', 'resposta ruim', 'OTHER', '');
});

it('aviso de erro do Assistente não tem Denunciar', async () => {
    mockSend.mockRejectedValue(new Error('x'));
    await ask();
    await screen.findByText(/Erro ao consultar o assistente/);
    expect(screen.queryByRole('button', { name: /^Denunciar/ })).not.toBeInTheDocument();
});
