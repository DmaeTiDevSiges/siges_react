import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { ProfileScreen } from './ProfileScreen';

/** Usuário logado; null = ainda carregando. */
let mockLogged: Record<string, unknown> | null = null;
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, {
        get: (_t, name) => name === 'getUserSignatureUrl' ? () => ''
            : name === 'getCurrentUser' && mockLogged ? async () => mockLogged
            : () => new Promise(() => {}),
    }),
}));
jest.mock('../../hooks/useNetworkStatus', () => ({
    useNetworkStatus: () => ({ isOnline: true, isOffline: false }),
}));
jest.mock('../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({ refreshPermissions: () => Promise.resolve(), can: () => false }),
}));
jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: true }) }));

jest.mock('../../components/ui/FaceDetectionCamera', () => ({ FaceDetectionCamera: () => <div>câmera aberta</div> }));
jest.mock('../../components/users/AccountDeletionSection', () => ({ AccountDeletionSection: () => <div>Excluir conta</div> }));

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

describe('ProfileScreen — fim da tela', () => {
    it('não há escolha de estilo; a versão fica por último, depois de "Excluir conta"', async () => {
        mockLogged = { id: '2', uuid: 'b' };
        renderScreen({ onUserUpdate: () => {} });
        const deletion = await screen.findByText('Excluir conta');
        mockLogged = null;
        expect(screen.queryByText('Estilo do app')).toBeNull();
        const version = screen.getByTestId('app-version');
        expect(version).toHaveTextContent('SIGES vteste');
        expect(Boolean(deletion.compareDocumentPosition(version) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    });
});

describe('ProfileScreen — foto', () => {
    const camera = () => screen.queryByTitle('Capturar Selfie');
    const withUser = (extra: Record<string, unknown>) => ({ user: { ...(user as object), ...extra } as never });

    it('sem foto ou com a foto recusada, a câmera fica à mão sem precisar editar o perfil', () => {
        const { unmount } = renderScreen(withUser({ hasPhoto: false }));
        expect(camera()).toBeInTheDocument();
        unmount();
        renderScreen(withUser({ hasPhoto: true, imgFaceVerified: false }));
        expect(camera()).toBeInTheDocument();
    });

    it('com a foto em ordem ou no perfil de outra pessoa, não aparece', () => {
        const { unmount } = renderScreen(withUser({ hasPhoto: true, imgFaceVerified: true }));
        expect(camera()).toBeNull();
        unmount();
        renderScreen({ ...withUser({ hasPhoto: false }), viewingOtherUser: true });
        expect(camera()).toBeNull();
    });

    it('vindo do lembrete, já abre a câmera e avisa que atendeu o pedido', () => {
        const onCameraOpened = jest.fn();
        renderScreen({ ...withUser({ hasPhoto: false }), openCamera: true, onCameraOpened });
        expect(screen.getByText('câmera aberta')).toBeInTheDocument();
        expect(onCameraOpened).toHaveBeenCalledTimes(1);
    });
});

describe('ProfileScreen — ajuda', () => {
    it('no próprio perfil, o item Ajuda abre os manuais', () => {
        const onOpenHelp = jest.fn();
        renderScreen({ onOpenHelp });
        fireEvent.click(screen.getByRole('button', { name: /^.*Ajuda.*Manuais/ }));
        expect(onOpenHelp).toHaveBeenCalledTimes(1);
    });

    it('no perfil de outra pessoa, não aparece', () => {
        renderScreen({ onOpenHelp: jest.fn(), viewingOtherUser: true });
        expect(screen.queryByText('Ajuda')).toBeNull();
    });
});

describe('ProfileScreen — kit de componentes', () => {
    const env = process.env as Record<string, string | undefined>;
    beforeEach(() => { env.DEV = 'true'; });
    afterEach(() => { delete env.DEV; mockLogged = null; });

    const open = async (isAdminSuper: boolean) => {
        mockLogged = { id: '2', uuid: 'b', isAdminSuper };
        renderScreen({ onUserUpdate: () => {} });
        // "Excluir conta" só aparece depois que o usuário logado carrega.
        await screen.findByText('Excluir conta');
    };

    it('super admin vê o ícone', async () => {
        await open(true);
        expect(screen.getByTitle('Ver kit de componentes')).toBeInTheDocument();
    });

    it('os demais perfis não veem o ícone', async () => {
        await open(false);
        expect(screen.queryByTitle('Ver kit de componentes')).toBeNull();
    });
});
