import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockData: Record<string, jest.Mock> = { getCommunityRulesAccepted: jest.fn(), acceptCommunityRules: jest.fn() };
const mockToastError = jest.fn();
jest.mock('../services/dataService', () => ({
    dataService: new Proxy({}, { get: (_t, name: string) => (...a: unknown[]) => mockData[name](...a) }),
}));
jest.mock('sonner', () => ({ toast: { error: (...a: unknown[]) => mockToastError(...a) } }));

import { useCommunityRules } from './useCommunityRules';

const action = jest.fn();
const Harness = () => {
    const { requireAcceptance, modal } = useCommunityRules();
    return <><button onClick={() => requireAcceptance(action)}>Agir</button>{modal}</>;
};
const open = () => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Harness /></QueryClientProvider>,
);
const act1 = () => fireEvent.click(screen.getByText('Agir'));
const rules = () => screen.queryByRole('dialog', { name: 'Regras da Comunidade' });

beforeEach(() => {
    jest.clearAllMocks();
    mockData.getCommunityRulesAccepted.mockReset().mockResolvedValue(false);
    mockData.acceptCommunityRules.mockReset().mockResolvedValue(undefined);
});

it('com aceite, executa direto e a janela não aparece', async () => {
    mockData.getCommunityRulesAccepted.mockResolvedValue(true);
    open();
    act1();
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    expect(rules()).toBeNull();
});

it('sem aceite, mostra o texto aprovado; aceitar executa uma vez e não pergunta de novo', async () => {
    open();
    act1();
    await waitFor(() => expect(rules()).not.toBeNull());
    expect(rules()!.textContent).toContain('Este espaço é para quem trabalha com o SIGES. Trate todos com respeito. Não publique ofensa, assédio, discriminação, ameaça, conteúdo sexual ou violento, nem informação falsa. Não exponha dados pessoais, de clientes ou senhas, e só publique fotos de pessoas que concordaram. Os administradores podem remover publicações. Você pode denunciar conteúdo e bloquear pessoas a qualquer momento.');
    expect(action).not.toHaveBeenCalled();
    const accept = screen.getByRole('button', { name: 'Aceitar e continuar' });
    fireEvent.click(accept);
    fireEvent.click(accept);
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    expect(mockData.acceptCommunityRules).toHaveBeenCalledTimes(1);
    expect(rules()).toBeNull();
    act1();
    await waitFor(() => expect(action).toHaveBeenCalledTimes(2));
    expect(rules()).toBeNull();
});

it('fechar não executa nem aceita', async () => {
    open();
    act1();
    fireEvent.click(await screen.findByRole('button', { name: 'Agora não' }));
    expect(rules()).toBeNull();
    expect(action).not.toHaveBeenCalled();
    expect(mockData.acceptCommunityRules).not.toHaveBeenCalled();
});

it('erro ao aceitar mantém a janela e avisa', async () => {
    mockData.acceptCommunityRules.mockRejectedValue(new Error('Sem conexão.'));
    open();
    act1();
    fireEvent.click(await screen.findByRole('button', { name: 'Aceitar e continuar' }));
    expect(await screen.findByText('Sem conexão.')).toBeTruthy();
    expect(rules()).not.toBeNull();
    expect(action).not.toHaveBeenCalled();
});

it('sem saber se aceitou, não executa e avisa; depois funciona', async () => {
    mockData.getCommunityRulesAccepted.mockRejectedValue(new Error('Sem conexão.'));
    open();
    await act(async () => {});
    act1();
    await waitFor(() => expect(mockToastError).toHaveBeenCalledWith('Sem conexão.'));
    expect(action).not.toHaveBeenCalled();
    mockData.getCommunityRulesAccepted.mockResolvedValue(true);
    act1();
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
});

it('toque duplo enquanto confere executa uma vez', async () => {
    let answer: (accepted: boolean) => void = () => {};
    mockData.getCommunityRulesAccepted.mockReturnValue(new Promise(resolve => { answer = resolve; }));
    open();
    act1();
    act1();
    await act(async () => answer(true));
    await waitFor(() => expect(action).toHaveBeenCalled());
    expect(action).toHaveBeenCalledTimes(1);
});
