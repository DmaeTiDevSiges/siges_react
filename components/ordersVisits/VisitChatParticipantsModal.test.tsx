import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockData = { getUsers: jest.fn() };
jest.mock('../../services/dataService', () => ({ dataService: mockData }));
jest.mock('../ui/UserAvatar', () => ({ UserAvatar: () => null }));

import type { OrderVisitChatParticipant } from '../../types';
import { VisitChatParticipantsModal } from './VisitChatParticipantsModal';

const participant = (userId: string, userName: string): OrderVisitChatParticipant => ({ id: userId, ovId: '9', userId, userName, createdAt: '' });
const onToggle = jest.fn();
const open = (updatingUserId: string | null = null) => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <VisitChatParticipantsModal isOpen onClose={jest.fn()} currentUserId="1" updatingUserId={updatingUserId} onToggle={onToggle}
            participants={[participant('1', 'Eu'), participant('2', 'Tiago'), participant('5', 'Desativado')]} />
    </QueryClientProvider>,
);

beforeEach(() => {
    jest.clearAllMocks();
    mockData.getUsers.mockResolvedValue([
        { id: '1', nameShort: 'Eu', statusId: 2 },
        { id: '2', nameShort: 'Tiago', statusId: 2 },
        { id: '3', nameShort: 'João', nameFull: 'João Lima', email: 'joao@x.com', statusId: 2 },
        { id: '4', nameShort: 'Inativo', statusId: 3 },
    ]);
});

it('separa participantes (inclusive desativados) de quem pode entrar, sem o próprio usuário', async () => {
    open();
    await screen.findByRole('button', { name: 'Adicionar João' });
    const members = within(screen.getByRole('region', { name: 'Participantes' }));
    expect(members.getAllByRole('button').map(b => b.getAttribute('aria-label'))).toEqual(['Remover Desativado', 'Remover Tiago']);
    expect(within(screen.getByRole('region', { name: 'Adicionar' })).getAllByRole('listitem')).toHaveLength(1);
    expect(screen.queryByText('Eu')).toBeNull();
});

it('adiciona e remove pela pessoa', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Adicionar João' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remover Tiago' }));
    expect(onToggle.mock.calls).toEqual([['3'], ['2']]);
});

it('busca ignora acentos e vale para os dois grupos', async () => {
    open();
    await screen.findByRole('button', { name: 'Adicionar João' });
    fireEvent.change(screen.getByPlaceholderText('Buscar por nome ou e-mail'), { target: { value: 'joao l' } });
    expect(screen.getByRole('button', { name: 'Adicionar João' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remover Tiago' })).toBeNull();
});

it('durante uma alteração os botões esperam', async () => {
    open('3');
    expect(await screen.findByRole('button', { name: 'Adicionar João' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Remover Tiago' })).toBeDisabled();
});
