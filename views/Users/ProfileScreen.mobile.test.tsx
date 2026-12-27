import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

let mockLogged: Record<string, unknown>;
const mockStatus = jest.fn();
const mockRequest = jest.fn(async (..._a: unknown[]) => ({ requestId: 'req-1', status: 'SENT' }));
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, {
        get: (_t, name) => {
            if (name === 'getUserSignatureUrl') return () => '';
            if (name === 'getCurrentUser') return async () => mockLogged;
            if (name === 'getMobileVerificationStatus') return mockStatus;
            if (name === 'requestMobileVerification') return mockRequest;
            if (name === 'confirmMobileVerification') return async () => 'OK';
            if (/CompanyJobs/.test(String(name))) return async () => [];
            return () => new Promise(() => {});
        },
    }),
}));
jest.mock('../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isConnected: true }) }));
jest.mock('../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({ refreshPermissions: () => Promise.resolve(), can: () => false }),
}));
jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: true }) }));
jest.mock('../../components/users/AccountDeletionSection', () => ({ AccountDeletionSection: () => null }));

import { ProfileScreen } from './ProfileScreen';

const user = { id: '2', uuid: 'b', nameFull: 'Fulano de Tal', isAvailable: true, mobile: '51911112222' };
const onUserUpdate = jest.fn();
const SEND = { name: /Enviar código/ };

const open = async (logged: Record<string, unknown>, other: boolean) => {
    mockLogged = logged;
    await act(async () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <ProfileScreen user={user as never} onBack={() => {}} onUserUpdate={onUserUpdate} viewingOtherUser={other} />
            </QueryClientProvider>,
        );
    });
    // Os efeitos rodam ao sair do act: só então a consulta da situação começa.
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
};

beforeAll(() => {
    (globalThis as Record<string, unknown>).__BUILD_ID__ = 'teste';
    window.matchMedia = (() => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })) as never;
});
beforeEach(() => {
    jest.clearAllMocks();
    mockStatus.mockResolvedValue({ isVerified: false, verifiedAt: null, isSelf: false, sharedWith: [], pendingRequestId: null, pendingMobile: null });
});

it('a própria pessoa verifica, e a tela passa a mostrar o número confirmado', async () => {
    await open(user, false);
    await act(async () => { fireEvent.click(screen.getByRole('button', SEND)); });
    expect(mockRequest).toHaveBeenCalledWith('2', '(51) 91111-2222');
    fireEvent.change(screen.getByLabelText(/Código/), { target: { value: '482913' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmar' })); });
    expect(screen.getByLabelText('Telefone / Celular')).toHaveValue('(51) 91111-2222');
    expect(onUserUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ id: '2', mobile: '51911112222' }));
});

it('o administrador não verifica o celular de outra pessoa aqui, só na Revisão da equipe', async () => {
    await open({ id: '1', uuid: 'a', isAdmin: true }, true);
    expect(screen.getByLabelText('Telefone / Celular')).toBeInTheDocument();
    expect(screen.queryByRole('button', SEND)).toBeNull();
    expect(mockStatus).not.toHaveBeenCalled();
});

it('colega comum não vê a verificação', async () => {
    await open({ id: '1', uuid: 'a' }, true);
    expect(screen.queryByRole('button', SEND)).toBeNull();
    expect(mockStatus).not.toHaveBeenCalled();
});

it('verificar durante a edição não descarta o que ainda não foi salvo', async () => {
    await open(user, false);
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    fireEvent.change(screen.getByLabelText('Telefone / Celular'), { target: { value: '51999998888' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', SEND)); });
    expect(mockRequest).toHaveBeenCalledWith('2', '(51) 99999-8888');
    fireEvent.change(screen.getByLabelText(/Código/), { target: { value: '482913' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmar' })); });
    expect(screen.getByLabelText('Telefone / Celular')).toHaveValue('(51) 99999-8888');
    // Avisar o App agora recarregaria todos os campos do formulário; o Salvar avisa depois.
    expect(onUserUpdate).not.toHaveBeenCalledWith(expect.objectContaining({ mobile: '51999998888' }));
});

it('cancelar a edição mantém o celular que acabou de ser verificado e avisa o App', async () => {
    await open(user, false);
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    fireEvent.change(screen.getByLabelText('Telefone / Celular'), { target: { value: '51999998888' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', SEND)); });
    fireEvent.change(screen.getByLabelText(/Código/), { target: { value: '482913' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmar' })); });
    fireEvent.click(screen.getByText('Cancelar'));
    expect(screen.getByLabelText('Telefone / Celular')).toHaveValue('(51) 99999-8888');
    expect(onUserUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ mobile: '51999998888' }));
});
