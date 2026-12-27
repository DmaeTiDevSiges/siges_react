import React from 'react';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockMove = jest.fn();
const mockInactivate = jest.fn();
const mockConfirm = jest.fn();
const mockToast = { success: jest.fn(), error: jest.fn() };
jest.mock('../services/dataService', () => ({
    dataService: {
        moveUserReview: (...a: unknown[]) => mockMove(...a),
        inactivateUserReview: (...a: unknown[]) => mockInactivate(...a),
        confirmUsersReview: (...a: unknown[]) => mockConfirm(...a),
    },
}));
jest.mock('../services/core/supabase', () => ({ supabase: {} }));
jest.mock('sonner', () => ({ toast: mockToast }));

import type { ReviewBoard } from '../services/users/usersReviewService';
import { reviewBoard, reviewPerson } from '../tests/usersReviewFixture';
import { usersReviewKey, useUsersReviewActions } from './useUsersReviewActions';

const ana = reviewPerson('1', 'Ana');
const bia = reviewPerson('2', 'Bia');
const setup = () => {
    const client = new QueryClient();
    client.setQueryData(usersReviewKey('10'), reviewBoard([ana, bia]));
    const invalidate = jest.spyOn(client, 'invalidateQueries');
    const { result } = renderHook(() => useUsersReviewActions('10'), {
        wrapper: ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    });
    const teamOf = (id: string) => client.getQueryData<ReviewBoard>(usersReviewKey('10'))!.people.find(p => p.id === id)!.teamId;
    return { result, invalidate, teamOf };
};
beforeEach(() => jest.clearAllMocks());

it('mover muda a coluna na hora e recarrega o quadro ao terminar', async () => {
    let finish!: () => void;
    mockMove.mockReturnValue(new Promise<void>(resolve => { finish = resolve; }));
    const { result, invalidate, teamOf } = setup();
    await act(async () => { void result.current.move(ana, '2'); });
    expect(mockMove).toHaveBeenCalledWith('1', '2');
    expect(teamOf('1')).toBe('2');
    expect(invalidate).not.toHaveBeenCalled();
    await act(async () => { finish(); });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: usersReviewKey('10') });
});

it('recusa do banco: só a pessoa recusada volta, com a mensagem, e o quadro é recarregado', async () => {
    let refuse!: (e: Error) => void;
    mockMove.mockReturnValueOnce(new Promise<void>((_, reject) => { refuse = reject; })).mockResolvedValueOnce(undefined);
    const { result, invalidate, teamOf } = setup();
    await act(async () => { void result.current.move(ana, '2'); });
    await act(async () => { void result.current.move(bia, '2'); });
    await act(async () => { refuse(new Error('A pessoa está com uma visita em andamento e não pode mudar de equipe.')); });
    expect(teamOf('1')).toBe('1');
    expect(teamOf('2')).toBe('2');
    expect(mockToast.error).toHaveBeenCalledWith('A pessoa está com uma visita em andamento e não pode mudar de equipe.');
    expect(invalidate).toHaveBeenCalled();
});

it('inativar recusado mostra a mensagem do banco e devolve falso', async () => {
    mockInactivate.mockRejectedValue(new Error('A pessoa está com uma visita em andamento e não pode ser inativada.'));
    const { result, invalidate } = setup();
    let done: boolean | undefined;
    await act(async () => { done = await result.current.inactivate(ana); });
    expect(done).toBe(false);
    expect(mockToast.error).toHaveBeenCalledWith('A pessoa está com uma visita em andamento e não pode ser inativada.');
    expect(invalidate).toHaveBeenCalled();
});

it('confirmar devolve quem ficou de fora', async () => {
    mockConfirm.mockResolvedValue([{ userId: '1', isConfirmed: true, missing: [] }, { userId: '2', isConfirmed: false, missing: ['MOBILE'] }]);
    const { result } = setup();
    let left: unknown;
    await act(async () => { left = await result.current.confirm([ana, bia]); });
    expect(mockConfirm).toHaveBeenCalledWith(['1', '2']);
    expect(left).toEqual([{ person: bia, missing: ['MOBILE'] }]);
    expect(mockToast.success).toHaveBeenCalledWith('1 pessoa confirmada');
});
