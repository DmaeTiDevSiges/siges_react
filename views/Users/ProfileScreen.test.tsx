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
const mockUi = { available: true, isV2: false, setUiVersion: jest.fn() };
jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => mockUi }));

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
        expect(screen.queryByRole('radiogroup', { name: 'Estilo do app' })).not.toBeInTheDocument();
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

describe('ProfileScreen — estilo do app', () => {
    beforeEach(() => { Object.assign(mockUi, { available: true, isV2: false }); mockUi.setUiVersion.mockClear(); });
    afterAll(() => { Object.assign(mockUi, { available: true, isV2: false }); });

    const option = (name: string) => screen.getByRole('radio', { name });

    it('no estilo Atual, tocar em Novo troca; a versão não aparece no fim', () => {
        renderScreen();
        expect(option('Atual')).toBeChecked();
        expect(option('Novo')).not.toBeChecked();
        fireEvent.click(option('Novo'));
        expect(mockUi.setUiVersion).toHaveBeenCalledWith('v2');
        expect(screen.queryByTestId('app-version')).toBeNull();
    });

    it('no estilo Novo, tocar em Atual volta; a versão aparece no fim', () => {
        mockUi.isV2 = true;
        renderScreen();
        expect(option('Novo')).toBeChecked();
        fireEvent.click(option('Atual'));
        expect(mockUi.setUiVersion).toHaveBeenCalledWith('v1');
        expect(screen.getByTestId('app-version')).toHaveTextContent('SIGES vteste');
    });

    it('com o estilo novo indisponível, a escolha não aparece', () => {
        mockUi.available = false;
        renderScreen();
        expect(screen.queryByRole('radiogroup', { name: 'Estilo do app' })).toBeNull();
    });

    it('a escolha vem antes de "Excluir conta"; a versão fica por último', async () => {
        mockUi.isV2 = true;
        mockLogged = { id: '2', uuid: 'b' };
        renderScreen({ onUserUpdate: () => {} });
        const follows = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
        const deletion = await screen.findByText('Excluir conta');
        mockLogged = null;
        expect(follows(screen.getByRole('radiogroup', { name: 'Estilo do app' }), deletion)).toBe(true);
        expect(follows(deletion, screen.getByTestId('app-version'))).toBe(true);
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

    it('os demais perfis não veem o ícone, mas continuam com a escolha de estilo', async () => {
        await open(false);
        expect(screen.queryByTitle('Ver kit de componentes')).toBeNull();
        expect(screen.getByRole('radiogroup', { name: 'Estilo do app' })).toBeInTheDocument();
    });
});
