import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockData = {
    getUsersReviewBoard: jest.fn(), moveUserReview: jest.fn(), inactivateUserReview: jest.fn(), confirmUsersReview: jest.fn(),
    saveUserReview: jest.fn(), searchVehicles: jest.fn(async () => []), getMobileVerificationStatus: jest.fn(async () => null),
};
const mockToast = { success: jest.fn(), error: jest.fn() };
let mockDragEnd: (event: any) => void;
jest.mock('../../../services/dataService', () => ({ dataService: mockData }));
jest.mock('../../../services/core/supabase', () => ({ supabase: {} }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isConnected: true }) }));
jest.mock('../../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: true, hideValues: false }) }));
jest.mock('sonner', () => ({ toast: mockToast }));
// O jsdom não tem medidas: o arraste é simulado pelo evento final.
jest.mock('@dnd-kit/core', () => ({
    ...jest.requireActual('@dnd-kit/core'),
    DndContext: ({ children, onDragEnd }: any) => { mockDragEnd = onDragEnd; return children; },
    DragOverlay: () => null,
}));

import type { User } from '../../../types';
import type { ReviewPerson } from '../../../services/users/usersReviewService';
import { reviewBoard, reviewPerson, reviewTeam } from '../../../tests/usersReviewFixture';
import { UsersReviewScreen } from './UsersReviewScreen';

const PEOPLE = [
    reviewPerson('1', 'Ana', { isTeamLeader: true }),
    reviewPerson('2', 'Bruno', { missing: ['MOBILE'], homeTeamId: '2', homeTeamName: 'Equipe 2' }),
    reviewPerson('3', 'Caio', { teamId: '2', isTeamLeader: true }),
    reviewPerson('4', 'Duda', { teamId: '2', inVisit: true }),
    reviewPerson('6', 'Fábio', { isConfirmed: true }),
    reviewPerson('7', 'Gil', { isAdmin: true, isSelf: true }),
];
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
const open = async (people: ReviewPerson[] = PEOPLE, teams = [reviewTeam('1'), reviewTeam('2'), reviewTeam('3', { isAvailable: false })]) => {
    mockData.getUsersReviewBoard.mockResolvedValue(reviewBoard(people, teams));
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <UsersReviewScreen currentUser={{ id: '7', isAdmin: true } as User} />
        </QueryClientProvider>,
    );
    await settle();
};
const click = async (name: string | RegExp, root: ReturnType<typeof within> | typeof screen = screen) => {
    fireEvent.click(root.getByRole('button', { name }));
    await settle();
};
const drop = async (personId: string, columnId: string) => {
    await act(async () => { mockDragEnd({ active: { id: personId }, over: { id: columnId } }); });
    await settle();
};
const dialog = () => within(screen.getByRole('dialog'));

beforeEach(() => {
    jest.clearAllMocks();
    mockData.moveUserReview.mockResolvedValue('nova');
    mockData.inactivateUserReview.mockResolvedValue(undefined);
});

it('arrastar e "Mover" gravam do mesmo jeito', async () => {
    await open();
    await drop('2', '2');
    await click('Mover Bruno');
    await click(/^EQ-2/, dialog());
    expect(mockData.moveUserReview.mock.calls).toEqual([['2', '2', 'v2'], ['2', '2', 'v2']]);
    expect(screen.queryByRole('dialog')).toBeNull();
});

it('"Mover" não oferece a equipe atual nem a desativada', async () => {
    await open();
    await click('Mover Caio');
    expect(dialog().getByRole('button', { name: /^EQ-1/ })).toBeInTheDocument();
    expect(dialog().queryByRole('button', { name: /^EQ-2/ })).toBeNull();
    expect(dialog().queryByRole('button', { name: /^EQ-3/ })).toBeNull();
});

it('soltar fora, na mesma equipe ou durante visita não grava nada', async () => {
    await open();
    await act(async () => { mockDragEnd({ active: { id: '2' }, over: null }); });
    await drop('2', '1');
    await drop('4', '1');
    await drop('2', 'no-team');
    expect(mockData.moveUserReview).not.toHaveBeenCalled();
});

it('mover o único líder pede confirmação', async () => {
    await open();
    await drop('1', '2');
    expect(dialog().getByText(/EQ-1 ficará sem líder\./)).toBeInTheDocument();
    expect(mockData.moveUserReview).not.toHaveBeenCalled();
    await click('Mover mesmo assim', dialog());
    expect(mockData.moveUserReview).toHaveBeenCalledWith('1', '2', 'v1');
});

it('havendo outro líder, move sem perguntar', async () => {
    await open([...PEOPLE, reviewPerson('8', 'Hugo', { isTeamLeader: true })]);
    await drop('1', '2');
    expect(mockData.moveUserReview).toHaveBeenCalledWith('1', '2', 'v1');
});

it('arrastar para Inativos só inativa depois de confirmar', async () => {
    await open();
    await drop('1', 'inactive');
    expect(dialog().getByText(/Ana/)).toBeInTheDocument();
    expect(dialog().getByText(/EQ-1 ficará sem líder\./)).toBeInTheDocument();
    expect(mockData.inactivateUserReview).not.toHaveBeenCalled();
    await click('INATIVAR', dialog());
    expect(mockData.inactivateUserReview).toHaveBeenCalledWith('1');
});

it('"Inativar" também está em Mover, menos para a própria pessoa', async () => {
    await open();
    await click('Mover Bruno');
    await click('Inativar', dialog());
    await click('INATIVAR', dialog());
    expect(mockData.inactivateUserReview).toHaveBeenCalledWith('2');
    await click(/^Todos/);
    await click('Mover Gil');
    expect(dialog().queryByRole('button', { name: 'Inativar' })).toBeNull();
});

it('emprestado: tornar definitivo ou devolver à origem', async () => {
    await open();
    await click('Mover Bruno');
    await click(/^Tornar definitivo em EQ-1/, dialog());
    await click('Mover Bruno');
    await click(/^Devolver a Equipe 2/, dialog());
    expect(mockData.moveUserReview.mock.calls).toEqual([['2', '1', 'v2'], ['2', '2', 'v2']]);
});

it('"+ Integrante" busca quem está fora da equipe e transfere', async () => {
    await open();
    await click('Integrante', within(screen.getByRole('region', { name: 'EQ-1' })));
    expect(dialog().queryByRole('button', { name: /Bruno/ })).toBeNull();
    expect(dialog().getByRole('button', { name: /Duda/ })).toBeDisabled();
    fireEvent.change(dialog().getByPlaceholderText('Buscar pessoa'), { target: { value: 'cai' } });
    expect(dialog().queryByRole('button', { name: /Duda/ })).toBeNull();
    await click(/Caio/, dialog());
    // Caio é o único líder da EQ-2.
    await click('Mover mesmo assim', dialog());
    expect(mockData.moveUserReview).toHaveBeenCalledWith('3', '1', 'v3');
});

it('"Confirmar equipe" envia todos os pendentes, mesmo com a busca, e lista quem ficou de fora', async () => {
    mockData.confirmUsersReview.mockResolvedValue([
        { userId: '1', isConfirmed: true, missing: [] }, { userId: '2', isConfirmed: false, missing: ['MOBILE'] },
    ]);
    await open();
    fireEvent.change(screen.getByPlaceholderText('Buscar pessoa'), { target: { value: 'ana' } });
    await click('Confirmar equipe', within(screen.getByRole('region', { name: 'EQ-1' })));
    expect(mockData.confirmUsersReview).toHaveBeenCalledWith(['1', '2']);
    expect(dialog().getByText('Bruno: falta celular verificado')).toBeInTheDocument();
    expect(mockToast.success).toHaveBeenCalledWith('1 pessoa confirmada');
});

it('equipe sem ninguém pendente não oferece confirmar', async () => {
    await open([reviewPerson('1', 'Ana', { isConfirmed: true })]);
    expect(within(screen.getByRole('region', { name: 'EQ-1' })).getByRole('button', { name: 'Confirmar equipe' })).toBeDisabled();
});

it.each([['arrastar', () => drop('5', '2')], ['"+ Integrante"', async () => {
    await click('Integrante', within(screen.getByRole('region', { name: 'EQ-2' })));
    await click(/Edu/, dialog());
}]])('%s um inativo abre a ficha com a equipe escolhida, sem ativar', async (_label, act_) => {
    await open([...PEOPLE, reviewPerson('5', 'Edu', { statusId: 3 })]);
    await act_();
    expect(dialog().getByRole('button', { name: 'Ativar e confirmar' })).toBeInTheDocument();
    expect(dialog().getByRole('combobox', { name: 'Equipe' })).toHaveTextContent('EQ-2');
    expect(mockData.moveUserReview).not.toHaveBeenCalled();
});

it('tocar na pessoa abre a ficha', async () => {
    await open();
    await click('Abrir ficha de Bruno');
    expect(dialog().getByRole('button', { name: 'Salvar e confirmar' })).toBeInTheDocument();
});

it('confirmar quem mudou de situação em outra tela explica, sem "falta" vazia', async () => {
    mockData.confirmUsersReview.mockResolvedValue([{ userId: '1', isConfirmed: false, missing: [] }, { userId: '2', isConfirmed: true, missing: [] }]);
    await open();
    await click('Confirmar equipe', within(screen.getByRole('region', { name: 'EQ-1' })));
    expect(dialog().getByText('Ana: a situação mudou, confira no quadro')).toBeInTheDocument();
});

it('pessoa que saiu da empresa com a ficha aberta: a mensagem do banco continua na tela', async () => {
    mockData.saveUserReview.mockRejectedValue(new Error('Esta pessoa não é da sua empresa. Atualize a tela.'));
    await open();
    await click('Abrir ficha de Bruno');
    mockData.getUsersReviewBoard.mockResolvedValue(reviewBoard(PEOPLE.filter(p => p.id !== '2')));
    await click('Salvar', dialog());
    expect(dialog().getByRole('alert')).toHaveTextContent('Esta pessoa não é da sua empresa. Atualize a tela.');
});

it('ficha aberta usa a versão de quando abriu, mesmo com o quadro recarregado', async () => {
    mockData.saveUserReview.mockRejectedValue(new Error('Os dados desta pessoa mudaram em outra tela.'));
    mockData.confirmUsersReview.mockResolvedValue([]);
    await open();
    await click('Abrir ficha de Bruno');
    mockData.getUsersReviewBoard.mockResolvedValue(reviewBoard(PEOPLE.map(p => (p.id === '2' ? { ...p, version: 'outra', teamId: '2' } : p))));
    await click('Salvar', dialog());
    await click('Salvar', dialog());
    expect(mockData.saveUserReview.mock.calls.map(c => c[2])).toEqual(['v2', 'v2']);
});
