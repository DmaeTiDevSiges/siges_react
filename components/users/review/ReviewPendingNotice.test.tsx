import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockBoard = jest.fn();
jest.mock('../../../services/dataService', () => ({ dataService: { getUsersReviewBoard: (...a: unknown[]) => mockBoard(...a) } }));

import type { User } from '../../../types';
import { ReviewPendingBadge, ReviewPendingNotice } from './ReviewPendingNotice';

const ADMIN = { id: '1', isAdmin: true } as User;
const person = (id: string, over = {}) => ({ id, statusId: 2, isAdmin: false, isConfirmed: false, ...over });
const board = (...people: unknown[]) => mockBoard.mockResolvedValue({ teams: [], people });
const onOpen = jest.fn();

const open = async (node: React.ReactElement) => {
    await act(async () => {
        render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>);
    });
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
};
beforeEach(() => jest.clearAllMocks());

it('mostra quantas pessoas ativas faltam revisar e abre a revisão', async () => {
    board(person('1'), person('2'), person('3', { isConfirmed: true }), person('4', { isAdmin: true }), person('5', { statusId: 3 }));
    await open(<ReviewPendingNotice currentUser={ADMIN} onOpen={onOpen} />);
    fireEvent.click(screen.getByRole('button', { name: /2 pessoas para revisar/ }));
    expect(onOpen).toHaveBeenCalledTimes(1);
});

it('uma pessoa: texto no singular', async () => {
    board(person('1'));
    await open(<ReviewPendingNotice currentUser={ADMIN} onOpen={onOpen} />);
    expect(screen.getByRole('button', { name: /1 pessoa para revisar/ })).toBeInTheDocument();
});

it('todos confirmados ou falha na consulta: não aparece', async () => {
    board(person('1', { isConfirmed: true }));
    await open(<ReviewPendingNotice currentUser={ADMIN} onOpen={onOpen} />);
    mockBoard.mockRejectedValue(new Error('sem internet'));
    await open(<ReviewPendingNotice currentUser={ADMIN} onOpen={onOpen} />);
    expect(mockBoard).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('button')).toBeNull();
});

it.each([['usuário comum', { id: '1' }], ['super administrador (escolhe a empresa na tela)', { id: '1', isAdmin: true, isAdminSuper: true }]])(
    '%s: nem consulta', async (_label, user) => {
        board(person('1'));
        await open(<ReviewPendingNotice currentUser={user as User} onOpen={onOpen} />);
        await open(<ReviewPendingBadge currentUser={user as User} />);
        expect(mockBoard).not.toHaveBeenCalled();
    });

it('em Ajustes, o selo mostra só o número, com descrição para leitor de tela', async () => {
    board(person('1'), person('2'));
    await open(<ReviewPendingBadge currentUser={ADMIN} />);
    expect(screen.getByLabelText('2 pessoas para revisar')).toHaveTextContent('2');
});
