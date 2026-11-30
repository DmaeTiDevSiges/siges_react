import React from 'react';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { ProfileScreen } from './ProfileScreen';

jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, {
        get: (_t, name) => name === 'getUserSignatureUrl' ? () => '' : () => new Promise(() => {}),
    }),
}));
jest.mock('../../hooks/useNetworkStatus', () => ({
    useNetworkStatus: () => ({ isOnline: true, isOffline: false }),
}));
jest.mock('../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({ refreshPermissions: () => Promise.resolve(), can: () => false }),
}));
jest.mock('../../contexts/UiVersionContext', () => ({
    useUiVersion: () => ({ available: true, isV2: false, setUiVersion: () => {} }),
}));

const user = { id: '2', uuid: 'b', nameFull: 'Fulano de Tal', isAvailable: true } as never;

const renderScreen = (props: Record<string, unknown> = {}) => render(
    <QueryClientProvider client={new QueryClient()}>
        <ProfileScreen user={user} onBack={() => {}} {...props} />
    </QueryClientProvider>,
);

const availabilityButton = () => document.getElementById('availability-button')!.closest('button')!;

beforeAll(() => {
    (globalThis as Record<string, unknown>).__BUILD_ID__ = 'teste';
    window.matchMedia = (() => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })) as never;
});

describe('ProfileScreen — outra pessoa', () => {
    it('mostra "Detalhe Usuário" sem as ações do próprio perfil', () => {
        renderScreen({ viewingOtherUser: true });
        expect(screen.getByText('Detalhe Usuário')).toBeInTheDocument();
        expect(screen.queryByTitle('Sair')).not.toBeInTheDocument();
        expect(screen.queryByTitle('Alternar Tema')).not.toBeInTheDocument();
        expect(screen.queryByTitle('Experimentar o visual novo')).not.toBeInTheDocument();
        expect(availabilityButton()).toBeDisabled();
        expect(screen.getByText('Está')).toBeInTheDocument();
    });

    it('no próprio perfil mantém título, Sair e disponibilidade', () => {
        renderScreen();
        expect(screen.getByText('Perfil')).toBeInTheDocument();
        expect(screen.getByTitle('Sair')).toBeInTheDocument();
        expect(availabilityButton()).toBeEnabled();
    });

    it('carregando usa o mesmo título', () => {
        renderScreen({ user: undefined, viewingOtherUser: true });
        expect(screen.getByText('Detalhe Usuário')).toBeInTheDocument();
    });
});
