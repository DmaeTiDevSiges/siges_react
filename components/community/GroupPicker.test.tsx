import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockData: Record<string, jest.Mock> = {
    getCommunityGroups: jest.fn(), saveCommunityGroup: jest.fn(), deleteCommunityGroup: jest.fn(), searchCommunityPeople: jest.fn(),
};
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, { get: (_t, name: string) => (...a: unknown[]) => mockData[name](...a) }),
}));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

import { GroupPicker, useGroupAudience } from './GroupPicker';
import { person } from '../../tests/communityFixtures';

const member = (id: string, name: string, alwaysSees = false) => ({ ...person(id, name), alwaysSees });
const OBRAS = { id: '6', name: 'Obras', people: [member('1', 'Ana'), member('2', 'Bia'), member('3', 'Edu', true)] };
let choice: ReturnType<typeof useGroupAudience>;
const onSubmit = jest.fn(e => e.preventDefault());
const Host = () => {
    choice = useGroupAudience(true);
    return <form onSubmit={onSubmit}><GroupPicker choice={choice} /></form>;
};
const open = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Host /></QueryClientProvider>);
const click = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }));
const choose = async (name: string) => {
    fireEvent.click(await screen.findByText('Escolha um grupo'));
    fireEvent.click(await screen.findByRole('option', { name }));
};

beforeEach(() => {
    jest.clearAllMocks();
    mockData.getCommunityGroups.mockReset().mockResolvedValue([OBRAS]);
    mockData.saveCommunityGroup.mockReset().mockResolvedValue('6');
    mockData.deleteCommunityGroup.mockReset().mockResolvedValue(undefined);
    mockData.searchCommunityPeople.mockReset().mockResolvedValue([person('1', 'Ana'), person('9', 'Davi')]);
});

it('sem grupo escolhido explica; escolhido, todos veem; desmarcar tira só a pessoa', async () => {
    open();
    await choose('Obras');
    expect(choice.problem).toBeNull();
    expect(choice.viewerIds).toEqual(['1', '2', '3']);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Bia' }));
    expect(choice.viewerIds).toEqual(['1', '3']);
    expect(screen.getByRole('checkbox', { name: 'Edu' })).toBeDisabled();
});

it('exige grupo e pelo menos uma pessoa', async () => {
    mockData.getCommunityGroups.mockResolvedValue([{ ...OBRAS, people: [member('1', 'Ana')] }]);
    open();
    expect(choice.problem).toBe('Escolha um grupo.');
    await choose('Obras');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ana' }));
    expect(choice.problem).toBe('Escolha pelo menos uma pessoa do grupo.');
});

it('cria o grupo e já o deixa escolhido, sem enviar o formulário de fora', async () => {
    mockData.getCommunityGroups.mockResolvedValueOnce([]);
    open();
    expect(await screen.findByText('Você ainda não tem grupos.')).toBeInTheDocument();
    click('Novo grupo');
    click('Salvar grupo');
    expect(screen.getByRole('alert')).toHaveTextContent('Dê um nome ao grupo.');
    fireEvent.change(screen.getByLabelText('Nome do grupo'), { target: { value: 'Obras' } });
    click('Salvar grupo');
    expect(screen.getByRole('alert')).toHaveTextContent('Escolha pelo menos uma pessoa.');
    fireEvent.click(await screen.findByRole('option', { name: /Ana/ }));
    expect(screen.queryByRole('option', { name: /Ana/ })).toBeNull();
    fireEvent.click(screen.getByRole('option', { name: /Davi/ }));
    click('Tirar Davi do grupo');
    click('Salvar grupo');
    await waitFor(() => expect(mockData.saveCommunityGroup).toHaveBeenCalledWith({ id: undefined, name: 'Obras', userIds: ['1'] }));
    await waitFor(() => expect(choice.groupId).toBe('6'));
    expect(screen.queryByLabelText('Nome do grupo')).toBeNull();
    expect(onSubmit).not.toHaveBeenCalled();
});

it('erro ao salvar mantém o que foi preenchido', async () => {
    mockData.saveCommunityGroup.mockRejectedValue(new Error('Você já tem um grupo com esse nome.'));
    open();
    await choose('Obras');
    click('Editar grupo');
    fireEvent.change(screen.getByLabelText('Nome do grupo'), { target: { value: 'Campo' } });
    click('Salvar grupo');
    expect(await screen.findByText('Você já tem um grupo com esse nome.')).toBeInTheDocument();
    expect(screen.getByLabelText('Nome do grupo')).toHaveValue('Campo');
});

it('excluir pede confirmação e desfaz a escolha', async () => {
    open();
    await choose('Obras');
    click('Editar grupo');
    click('Excluir grupo');
    expect(mockData.deleteCommunityGroup).not.toHaveBeenCalled();
    mockData.getCommunityGroups.mockResolvedValue([]);
    click('EXCLUIR');
    await waitFor(() => expect(mockData.deleteCommunityGroup).toHaveBeenCalledWith('6'));
    await waitFor(() => expect(choice.groupId).toBe(''));
    expect(choice.problem).toBe('Escolha um grupo.');
});

it('erro ao listar deixa tentar de novo', async () => {
    mockData.getCommunityGroups.mockRejectedValueOnce(new Error('x'));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Escolha um grupo')).toBeInTheDocument();
});
