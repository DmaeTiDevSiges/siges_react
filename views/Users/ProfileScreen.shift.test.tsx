import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockUpdateProfile = jest.fn(async (..._args: unknown[]) => {});
let mockCurrentUser: Record<string, unknown> = { id: '1', uuid: 'a', isAdmin: true };
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, {
        get: (_t, name) => {
            if (name === 'getUserSignatureUrl') return () => '';
            if (name === 'getCurrentUser') return async () => mockCurrentUser;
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
    useUiVersion: () => ({ isV2: true }),
}));

import { ProfileScreen } from './ProfileScreen';

const LABEL = /Dia de referência da escala 12x36/;
const onUserUpdate = jest.fn();

/** Alguém (administrador, por padrão) abre o perfil de outra pessoa. */
const openProfile = async (shift: Record<string, unknown> = {}) => {
    const user = { id: '2', uuid: 'b', nameFull: 'Fulano de Tal', isAvailable: true, ...shift } as never;
    await act(async () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <ProfileScreen user={user} onBack={() => {}} onUserUpdate={onUserUpdate} viewingOtherUser />
            </QueryClientProvider>,
        );
    });
};
const openSchedule = async (shift: Record<string, unknown>) => {
    await openProfile(shift);
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    fireEvent.click(screen.getByText('Jornada'));
};
const save = async () => { await act(async () => { fireEvent.click(screen.getByText('Salvar Perfil')); }); };

beforeAll(() => {
    (globalThis as Record<string, unknown>).__BUILD_ID__ = 'teste';
    window.matchMedia = (() => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })) as never;
});
beforeEach(() => { jest.clearAllMocks(); mockCurrentUser = { id: '1', uuid: 'a', isAdmin: true }; });

describe('ProfileScreen — botão Editar no rodapé', () => {
    const edit = () => screen.queryByRole('button', { name: 'Editar' });

    it('sem clicar em Editar, nenhum campo das abas aceita alteração', async () => {
        await openProfile({ workRegime: '12X36', shiftReferenceDate: '2026-12-17' });
        expect(screen.getByLabelText(/Nome Completo/)).toBeDisabled();
        fireEvent.click(screen.getByText('Jornada'));
        expect(screen.getByLabelText('Início do Turno')).toBeDisabled();
        expect(screen.getByLabelText('Término do Turno')).toBeDisabled();
        expect(screen.getByLabelText('12x36')).toBeDisabled();
        expect(screen.getByLabelText(LABEL)).toBeDisabled();
        fireEvent.click(screen.getByText('Acesso'));
        expect(screen.getByRole('combobox', { name: /Perfil de Acesso/ })).toHaveAttribute('aria-disabled', 'true');
        expect(screen.getByRole('combobox', { name: /Situação/ })).toHaveAttribute('aria-disabled', 'true');
    });

    it('Editar libera os campos e dá lugar a Salvar e Cancelar; Cancelar volta', async () => {
        await openProfile();
        fireEvent.click(edit()!);
        expect(edit()).toBeNull();
        expect(screen.getByText('Salvar Perfil')).toBeInTheDocument();
        expect(screen.getByLabelText(/Nome Completo/)).toBeEnabled();
        fireEvent.click(screen.getByText('Jornada'));
        expect(screen.getByLabelText('Início do Turno')).toBeEnabled();
        fireEvent.click(screen.getByText('Cancelar'));
        expect(edit()).toBeInTheDocument();
        expect(screen.getByLabelText('Início do Turno')).toBeDisabled();
    });

    it('Cancelar descarta o que foi digitado, em todas as abas', async () => {
        await openProfile({ nameShort: 'Fulano', mobile: '51911112222', shiftStart: '08:00:00', shiftEnd: '18:00:00', workRegime: '12X36', shiftReferenceDate: '2026-12-17' });
        fireEvent.click(edit()!);
        fireEvent.change(screen.getByLabelText(/Nome Completo/), { target: { value: 'Outro Nome' } });
        fireEvent.change(screen.getByLabelText('Telefone / Celular'), { target: { value: '51999998888' } });
        fireEvent.click(screen.getByText('Jornada'));
        fireEvent.change(screen.getByLabelText('Início do Turno'), { target: { value: '05:00' } });
        fireEvent.click(screen.getByLabelText('Segunda a sexta'));
        fireEvent.click(screen.getByText('Cancelar'));

        expect(screen.getByLabelText('Início do Turno')).toHaveValue('08:00');
        expect(screen.getByLabelText('12x36')).toBeChecked();
        expect(screen.getByLabelText(LABEL)).toHaveValue('2026-12-17');
        fireEvent.click(screen.getByText('Dados'));
        expect(screen.getByLabelText(/Nome Completo/)).toHaveValue('Fulano de Tal');
        expect(screen.getByLabelText('Telefone / Celular')).toHaveValue('(51) 91111-2222');

        // Editar de novo e salvar manda os dados de antes, não o que foi cancelado.
        fireEvent.click(edit()!);
        await save();
        expect(mockUpdateProfile.mock.calls[0][1]).toMatchObject({ nameFull: 'Fulano de Tal', mobile: '51911112222', shiftStart: '08:00', workRegime: '12X36' });
    });

    it('é o único caminho para editar: não há menu de opções', async () => {
        await openProfile();
        expect(edit()).toBeInTheDocument();
        expect(screen.queryByTitle('Opções')).toBeNull();
    });

    it('não aparece nas abas sem formulário', async () => {
        await openProfile();
        fireEvent.click(screen.getByText('Ranking'));
        expect(edit()).toBeNull();
    });

    it('colega comum não vê o botão', async () => {
        mockCurrentUser = { id: '9', uuid: 'z' };
        await openProfile();
        expect(edit()).toBeNull();
    });
});

describe('ProfileScreen — salvar recusado pelo banco', () => {
    it.each([
        ['visita em andamento', { code: '23514', message: 'A pessoa está com uma visita em andamento e não pode ser inativada.' }, 'A pessoa está com uma visita em andamento e não pode ser inativada.'],
        ['outro motivo', { code: '23514', message: 'new row violates check constraint' }, 'Erro ao atualizar perfil.'],
    ])('%s', async (_n, error, text) => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        mockUpdateProfile.mockRejectedValueOnce(error);
        await openSchedule({ shiftStart: '08:00:00', shiftEnd: '18:00:00', workRegime: 'SEG_SEX' });
        await save();
        expect(await screen.findByText(text)).toBeInTheDocument();
    });
});

describe('ProfileScreen — regime de trabalho', () => {
    it('mostra e mantém o regime e o dia de referência salvos', async () => {
        await openSchedule({ shiftStart: '19:00:00', shiftEnd: '07:00:00', workRegime: '12X36', shiftReferenceDate: '2026-12-17' });
        expect(screen.getByLabelText('12x36')).toBeChecked();
        expect(screen.getByLabelText(LABEL)).toHaveValue('2026-12-17');
        await save();
        const expected = { workRegime: '12X36', shiftReferenceDate: '2026-12-17' };
        expect(mockUpdateProfile.mock.calls[0][1]).toMatchObject(expected);
        expect(onUserUpdate.mock.calls[0][0]).toMatchObject(expected);
    });

    it('não salva 12x36 sem o dia de referência', async () => {
        await openSchedule({ workRegime: '12X36' });
        await save();
        expect(screen.getByText('Informe o dia de referência da escala 12x36.')).toBeInTheDocument();
        expect(mockUpdateProfile).not.toHaveBeenCalled();
    });

    it('apaga o dia de referência ao mudar para segunda a sexta', async () => {
        await openSchedule({ workRegime: '12X36', shiftReferenceDate: '2026-12-17' });
        fireEvent.click(screen.getByLabelText('Segunda a sexta'));
        expect(screen.queryByLabelText(LABEL)).not.toBeInTheDocument();
        await save();
        expect(mockUpdateProfile.mock.calls[0][1]).toMatchObject({ workRegime: 'SEG_SEX', shiftReferenceDate: null });
    });

    it('sem regime definido, nada vem marcado e o perfil continua salvando', async () => {
        await openSchedule({});
        expect(screen.getByLabelText('Segunda a sexta')).not.toBeChecked();
        expect(screen.getByLabelText('12x36')).not.toBeChecked();
        await save();
        // Perfil antigo em memória não traz o regime: salvar não pode apagar o que está no banco.
        const sent = mockUpdateProfile.mock.calls[0][1] as Record<string, unknown>;
        expect(sent.workRegime).toBeUndefined();
        expect(sent.shiftReferenceDate).toBeUndefined();
    });
});
