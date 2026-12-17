import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockUpdateProfile = jest.fn(async (..._args: unknown[]) => {});
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, {
        get: (_t, name) => {
            if (name === 'getUserSignatureUrl') return () => '';
            if (name === 'getCurrentUser') return async () => ({ id: '1', uuid: 'a', isAdmin: true });
            if (/CompanyJobs/.test(String(name))) return async () => [];
            if (name === 'updateProfile') return (...args: unknown[]) => mockUpdateProfile(...args);
            return () => new Promise(() => {});
        },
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

import { ProfileScreen } from './ProfileScreen';

const LABEL = /Dia de referência da escala 12x36/;
const onUserUpdate = jest.fn();

/** Administrador abre o perfil de outra pessoa, entra em edição e vai para a aba Jornada. */
const openSchedule = async (shift: Record<string, unknown>) => {
    const user = { id: '2', uuid: 'b', nameFull: 'Fulano de Tal', isAvailable: true, ...shift } as never;
    await act(async () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <ProfileScreen user={user} onBack={() => {}} onUserUpdate={onUserUpdate} viewingOtherUser />
            </QueryClientProvider>,
        );
    });
    fireEvent.click(screen.getByTitle('Opções'));
    fireEvent.click(screen.getByText('Editar Perfil'));
    fireEvent.click(screen.getByText('Jornada'));
};
const save = async () => { await act(async () => { fireEvent.click(screen.getByText('Salvar Perfil')); }); };

beforeAll(() => {
    (globalThis as Record<string, unknown>).__BUILD_ID__ = 'teste';
    window.matchMedia = (() => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })) as never;
});
beforeEach(() => jest.clearAllMocks());

describe('ProfileScreen — escala 12x36', () => {
    it('mostra e mantém o dia de referência salvo', async () => {
        await openSchedule({ shiftStart: '19:00:00', shiftEnd: '07:00:00', shiftReferenceDate: '2026-12-17' });
        expect(screen.getByLabelText(LABEL)).toHaveValue('2026-12-17');
        await save();
        expect(mockUpdateProfile.mock.calls[0][1]).toMatchObject({ shiftReferenceDate: '2026-12-17' });
        expect(onUserUpdate.mock.calls[0][0]).toMatchObject({ shiftReferenceDate: '2026-12-17' });
    });

    it('não salva 12x36 sem o dia de referência', async () => {
        await openSchedule({ shiftStart: '07:00:00', shiftEnd: '19:00:00' });
        await save();
        expect(screen.getByText('Informe o dia de referência da escala 12x36.')).toBeInTheDocument();
        expect(mockUpdateProfile).not.toHaveBeenCalled();
    });

    it('apaga o dia de referência ao mudar para 08:00–18:00', async () => {
        await openSchedule({ shiftStart: '07:00:00', shiftEnd: '19:00:00', shiftReferenceDate: '2026-12-17' });
        fireEvent.change(screen.getByLabelText('Início do Turno'), { target: { value: '08:00' } });
        fireEvent.change(screen.getByLabelText('Término do Turno'), { target: { value: '18:00' } });
        expect(screen.queryByLabelText(LABEL)).not.toBeInTheDocument();
        await save();
        expect(mockUpdateProfile.mock.calls[0][1]).toMatchObject({ shiftReferenceDate: null });
    });
});
