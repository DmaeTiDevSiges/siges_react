import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockMarkAsRead = jest.fn();
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, { get: (_target, name: string) => (name === 'markNotificationAsRead' ? mockMarkAsRead : async () => []) }),
}));

import type { UserNotification } from '../../types';
import { NotificationsList } from './NotificationsList';

it('o botão marca como lida, sem abrir a notificação', async () => {
    mockMarkAsRead.mockResolvedValue(undefined);
    const onRead = jest.fn();
    const onOpen = jest.fn();
    const list = [{ id: '1', title: 'Visita aprovada', body: 'Visita 10', createdAt: '2026-12-01T08:00:00' } as unknown as UserNotification];
    render(<NotificationsList notifications={list} onNotificationRead={onRead} onNotificationClick={onOpen} />);
    expect(screen.queryByRole('button', { name: /Excluir/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Marcar como lida' }));
    await waitFor(() => expect(onRead).toHaveBeenCalledWith('1'));
    expect(mockMarkAsRead).toHaveBeenCalledWith('1');
    expect(onOpen).not.toHaveBeenCalled();
    expect(screen.queryByText('Visita aprovada')).toBeNull();
});
