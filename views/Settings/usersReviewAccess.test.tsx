import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../services/dataService', () => ({
    dataService: { getUsersReviewBoard: async () => ({ teams: [], people: [{ id: '9', statusId: 2, isAdmin: false, isConfirmed: false }] }) },
}));

jest.mock('../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({ canView: () => false, canEdit: () => false, canCreate: () => false, canDelete: () => false, loading: false }),
}));
jest.mock('../../app/routes', () => new Proxy({ __esModule: true } as Record<string, unknown>, {
    get: (target, name: string) => target[name] ?? (() => <p>{`tela ${name}`}</p>),
}));

import type { User } from '../../types';
import { AppSettings } from './AppSettings';
import { SETTINGS_SCREENS, SettingsRouter } from './SettingsRouter';

const COMMON = { id: '1' } as User;
const ADMIN = { id: '2', isAdmin: true } as User;
const SUPER = { id: '3', isAdminSuper: true } as User;
const onNavigate = jest.fn();
const openRoute = async (currentUser: User) => {
    await act(async () => {
        render(<SettingsRouter currentScreen="users-review" onNavigate={onNavigate} ctx={{ currentUser, handleBack: jest.fn() } as any} />);
    });
};
const renderSettings = (user: User) => render(
    <QueryClientProvider client={new QueryClient()}><AppSettings currentUser={user} onNavigate={onNavigate} /></QueryClientProvider>,
);
beforeEach(() => jest.clearAllMocks());

it.each([['administrador', ADMIN, true], ['super', SUPER, true], ['usuário comum', COMMON, false]])(
    'Ajustes: "Revisão da equipe" para %s', (_label, user, visible) => {
        renderSettings(user);
        const item = screen.queryByRole('button', { name: /Revisão da equipe/ });
        expect(!!item).toBe(visible);
        item?.click();
        if (visible) expect(onNavigate).toHaveBeenCalledWith('users-review');
    });

it('Ajustes mostra ao administrador quantas pessoas faltam revisar', async () => {
    renderSettings(ADMIN);
    expect(await screen.findByLabelText('1 pessoa para revisar')).toBeInTheDocument();
});

it('a rota pertence a Ajustes e abre para administrador e super', async () => {
    expect(SETTINGS_SCREENS.has('users-review')).toBe(true);
    await openRoute(ADMIN);
    expect(screen.getByText('tela UsersReviewScreen')).toBeInTheDocument();
    expect(onNavigate).not.toHaveBeenCalled();
});

it('quem não é administrador volta para Ajustes', async () => {
    await openRoute(COMMON);
    expect(screen.queryByText('tela UsersReviewScreen')).toBeNull();
    expect(onNavigate).toHaveBeenCalledWith('settings');
});
