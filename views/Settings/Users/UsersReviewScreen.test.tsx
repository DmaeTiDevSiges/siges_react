import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockBoard = jest.fn();
const mockCompanies = jest.fn();
let mockOnline = true;
jest.mock('../../../services/dataService', () => ({
    dataService: {
        getUsersReviewBoard: (...a: unknown[]) => mockBoard(...a),
        getCompanies: (...a: unknown[]) => mockCompanies(...a),
    },
}));
jest.mock('../../../services/core/supabase', () => ({ supabase: {} }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isConnected: mockOnline }) }));
jest.mock('../../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: true, hideValues: false }) }));

import type { User } from '../../../types';
import { reviewBoard, reviewPerson, reviewTeam } from '../../../tests/usersReviewFixture';
import { UsersReviewScreen } from './UsersReviewScreen';

const ADMIN = { id: '90', isAdmin: true, companyId: '10' } as User;
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
const open = async (user: User = ADMIN) => {
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <UsersReviewScreen currentUser={user} />
        </QueryClientProvider>,
    );
    await settle();
};
const column = (name: RegExp) => screen.getByRole('region', { name });
const card = (name: string) => screen.getByRole('listitem', { name });

beforeEach(() => {
    jest.clearAllMocks();
    mockOnline = true;
    mockCompanies.mockResolvedValue([{ id: '10', name: 'Alfa' }, { id: '20', name: 'Beta' }]);
    mockBoard.mockResolvedValue(reviewBoard([
        reviewPerson('1', 'Ana', { isTeamLeader: true, vehicleId: '5', vehicleLabel: 'ABC1D23' }),
        reviewPerson('2', 'Bruno', { workRegime: '12X36', shiftStart: '07:00:00', shiftEnd: '19:00:00', missing: ['MOBILE'], homeTeamId: '2', homeTeamName: 'Equipe 2' }),
        reviewPerson('3', 'Caio', { isConfirmed: true, teamId: '2', inVisit: true }),
        reviewPerson('4', 'Dora', { isAdmin: true }),
        reviewPerson('5', 'Edu', { statusId: 3 }),
    ]));
});

it('abre nos pendentes, com o andamento da empresa', async () => {
    await open();
    expect(screen.getByText('1 de 3 confirmados')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pendentes: 2' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(column(/EQ-1/)).getAllByRole('listitem').map(i => i.getAttribute('aria-label'))).toEqual(['Ana', 'Bruno']);
    expect(screen.queryByText('Caio')).toBeNull();
    expect(within(column(/Inativos/)).getByText('Edu')).toBeInTheDocument();
});

it('filtra por confirmados, todos e nome', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmados: 1' }));
    expect(screen.getByText('Caio')).toBeInTheDocument();
    expect(screen.queryByText('Ana')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Todos: 4' }));
    expect(within(card('Dora')).getByText('administrador')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Buscar pessoa'), { target: { value: 'cai' } });
    expect(screen.queryByText('Ana')).toBeNull();
    expect(within(card('Caio')).getByText('em visita')).toBeInTheDocument();
});

it('o cartão mostra regime, expediente, veículo do líder, empréstimo e o que falta', async () => {
    await open();
    const ana = within(card('Ana'));
    expect(ana.getByText('Seg–Sex 08–18')).toBeInTheDocument();
    expect(ana.getByText('Veículo: ABC1D23')).toBeInTheDocument();
    expect(ana.getByLabelText('Líder')).toBeInTheDocument();
    expect(ana.getByText('pronto para confirmar')).toBeInTheDocument();
    const bruno = within(card('Bruno'));
    expect(bruno.getByText('12x36 07–19')).toBeInTheDocument();
    expect(bruno.getByText('emprestado de Equipe 2')).toBeInTheDocument();
    expect(bruno.getByText('falta: celular verificado')).toBeInTheDocument();
    expect(bruno.queryByText(/Veículo/)).toBeNull();
});

it('empresa sem equipe nem pessoa: explica o vazio', async () => {
    mockBoard.mockResolvedValue({ teams: [], people: [] });
    await open();
    expect(screen.getByText('Nenhuma equipe cadastrada nesta empresa.')).toBeInTheDocument();
});

it('erro ao carregar mostra a mensagem e tenta de novo', async () => {
    mockBoard.mockRejectedValueOnce(new Error('Somente o administrador da empresa pode revisar a equipe.'));
    await open();
    expect(screen.getByText('Somente o administrador da empresa pode revisar a equipe.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await settle();
    expect(screen.getByText('Ana')).toBeInTheDocument();
});

it('sem internet avisa e desabilita as ações, sem esconder o quadro', async () => {
    mockOnline = false;
    await open();
    expect(screen.getByText('Sem internet. Conecte-se para alterar a equipe.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mover Ana' })).toBeDisabled();
    expect(within(column(/EQ-1/)).getByRole('button', { name: 'Integrante' })).toBeDisabled();
    expect(within(column(/EQ-1/)).getByRole('button', { name: 'Confirmar equipe' })).toBeDisabled();
});

it('equipe desativada só aparece com pessoas e não recebe integrante', async () => {
    mockBoard.mockResolvedValue(reviewBoard([reviewPerson('1', 'Ana', { missing: ['TEAM'] })], [reviewTeam('1', { isAvailable: false })]));
    await open();
    expect(within(column(/EQ-1/)).getByText('Equipe desativada')).toBeInTheDocument();
    expect(within(column(/EQ-1/)).queryByRole('button', { name: 'Integrante' })).toBeNull();
});

it('o administrador comum usa a própria empresa, sem seletor', async () => {
    await open();
    expect(screen.queryByLabelText('Empresa')).toBeNull();
    expect(mockBoard).toHaveBeenCalledWith(undefined);
    expect(mockCompanies).not.toHaveBeenCalled();
});

it('o super administrador escolhe a empresa antes de carregar', async () => {
    await open({ id: '1', isAdminSuper: true, companyId: '1' } as User);
    expect(mockBoard).not.toHaveBeenCalled();
    expect(screen.getByText('Selecione uma empresa.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('combobox', { name: 'Empresa' }));
    fireEvent.click(screen.getByRole('option', { name: 'Beta' }));
    await settle();
    expect(mockBoard).toHaveBeenCalledWith('20');
});

it('o cartão mostra quem não tem celular', async () => {
    mockBoard.mockResolvedValue(reviewBoard([reviewPerson('1', 'Ana', { hasNoMobile: true, mobile: '' })]));
    await open();
    expect(within(card('Ana')).getByText('sem celular')).toBeInTheDocument();
});
