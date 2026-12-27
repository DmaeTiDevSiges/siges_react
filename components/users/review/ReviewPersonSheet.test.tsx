import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockData = {
    searchVehicles: jest.fn(), saveUserReview: jest.fn(), confirmUsersReview: jest.fn(), activateUserReview: jest.fn(),
    getMobileVerificationStatus: jest.fn(), requestMobileVerification: jest.fn(), confirmMobileVerification: jest.fn(),
};
const mockToast = { success: jest.fn(), error: jest.fn() };
let mockOnline = true;
jest.mock('../../../services/dataService', () => ({ dataService: mockData }));
jest.mock('../../../services/core/supabase', () => ({ supabase: {} }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isConnected: mockOnline }) }));
jest.mock('../../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: true, hideValues: false }) }));
jest.mock('sonner', () => ({ toast: mockToast }));

import type { ReviewPerson } from '../../../services/users/usersReviewService';
import { reviewPerson, reviewTeam } from '../../../tests/usersReviewFixture';
import { SHIFT_REFERENCE_REQUIRED_MESSAGE } from '../../../utils/shiftSchedule';
import { __resetBackHandlers, runBackHandlers } from '../../../utils/backButton';
import { ReviewPersonSheet } from './ReviewPersonSheet';

const TEAMS = [reviewTeam('1'), reviewTeam('2'), reviewTeam('3', { isAvailable: false })];
const ANA = reviewPerson('2', 'Ana', { vehicleId: '5' });
const BRUNO = reviewPerson('1', 'Bruno', { isTeamLeader: true, vehicleId: '6', vehicleLabel: 'XYZ - Moto' });
const onClose = jest.fn();
const onSaved = jest.fn();
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
const open = async (person: ReviewPerson = BRUNO, props: Partial<React.ComponentProps<typeof ReviewPersonSheet>> = {}) => {
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <ReviewPersonSheet person={person} people={[ANA, person]} teams={TEAMS} companyId="10" onClose={onClose} onSaved={onSaved} {...props} />
        </QueryClientProvider>,
    );
    await settle();
};
const click = async (name: string | RegExp) => { fireEvent.click(screen.getByRole('button', { name })); await settle(); };
const choose = (field: string, option: string | RegExp) => {
    fireEvent.click(screen.getByRole('combobox', { name: field }));
    fireEvent.click(screen.getByRole('option', { name: option }));
};
const SAVED = {
    teamId: '1', vehicleId: '6', hasNoVehicle: false, hasNoMobile: false, workRegime: 'SEG_SEX', shiftReferenceDate: null, shiftStart: '08:00', shiftEnd: '18:00',
};

beforeEach(() => {
    jest.clearAllMocks();
    __resetBackHandlers();
    mockOnline = true;
    mockData.searchVehicles.mockResolvedValue([{ id: '5', plates: 'ABC1D23', description: 'Gol' }, { id: '6', plates: 'XYZ', description: 'Moto' }]);
    mockData.saveUserReview.mockResolvedValue('v1b');
    mockData.confirmUsersReview.mockResolvedValue([{ userId: '1', isConfirmed: true, missing: [] }]);
    mockData.activateUserReview.mockResolvedValue([]);
    mockData.getMobileVerificationStatus.mockResolvedValue({ isVerified: false, verifiedAt: null, isSelf: false, sharedWith: [], pendingRequestId: 'req-1', pendingMobile: '51911112222' });
    mockData.confirmMobileVerification.mockResolvedValue('OK');
});

it('"Salvar" grava só a ficha', async () => {
    await open();
    fireEvent.change(screen.getByLabelText('Fim do expediente'), { target: { value: '17:00' } });
    await click('Salvar');
    expect(mockData.saveUserReview).toHaveBeenCalledWith('1', { ...SAVED, shiftEnd: '17:00' }, 'v1');
    expect(mockData.confirmUsersReview).not.toHaveBeenCalled();
    expect(onSaved).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
});

it('"Salvar e confirmar" grava e depois confirma', async () => {
    await open();
    await click('Salvar e confirmar');
    expect(mockData.saveUserReview).toHaveBeenCalledWith('1', SAVED, 'v1');
    expect(mockData.confirmUsersReview).toHaveBeenCalledWith(['1']);
    expect(onClose).toHaveBeenCalled();
});

it('faltando algo, a ficha continua aberta e diz o quê', async () => {
    mockData.confirmUsersReview.mockResolvedValue([{ userId: '1', isConfirmed: false, missing: ['MOBILE', 'VEHICLE'] }]);
    await open();
    await click('Salvar e confirmar');
    expect(screen.getByRole('alert')).toHaveTextContent('Dados salvos, mas não confirmados: falta celular verificado, veículo favorito.');
    expect(onSaved).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
});

it('inativo: "Ativar e confirmar", já na equipe em que foi solto', async () => {
    await open(reviewPerson('1', 'Bruno', { statusId: 3 }), { initialTeamId: '2' });
    expect(screen.queryByRole('button', { name: 'Salvar e confirmar' })).toBeNull();
    await click('Ativar e confirmar');
    expect(mockData.saveUserReview).toHaveBeenCalledWith('1', expect.objectContaining({ teamId: '2' }), 'v1');
    expect(mockData.activateUserReview).toHaveBeenCalledWith('1');
    expect(mockData.confirmUsersReview).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
});

it('administrador ativo só salva: não precisa de confirmação', async () => {
    await open(reviewPerson('1', 'Bruno', { isAdmin: true }));
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /confirmar/ })).toBeNull();
});

it('12x36 sem dia de referência: avisa e não grava', async () => {
    await open();
    fireEvent.click(screen.getByLabelText('12x36'));
    await click('Salvar');
    expect(screen.getByRole('alert')).toHaveTextContent(SHIFT_REFERENCE_REQUIRED_MESSAGE);
    expect(mockData.saveUserReview).not.toHaveBeenCalled();
});

it('sem equipe escolhida: avisa e não grava', async () => {
    await open(reviewPerson('1', 'Bruno', { teamId: null }));
    await click('Salvar');
    expect(screen.getByRole('alert')).toHaveTextContent('Escolha a equipe.');
    expect(mockData.saveUserReview).not.toHaveBeenCalled();
});

it('"Não usa veículo" limpa o veículo, e escolher um desmarca', async () => {
    await open();
    fireEvent.click(screen.getByLabelText('Não usa veículo'));
    expect(screen.getByRole('combobox', { name: 'Veículo favorito' })).not.toHaveTextContent('XYZ');
    choose('Veículo favorito', /ABC1D23/);
    expect(screen.getByLabelText('Não usa veículo')).not.toBeChecked();
    fireEvent.click(screen.getByLabelText('Não usa veículo'));
    await click('Salvar');
    expect(mockData.saveUserReview).toHaveBeenCalledWith('1', { ...SAVED, vehicleId: null, hasNoVehicle: true }, 'v1');
});

it('veículo repetido avisa, sem impedir', async () => {
    await open();
    choose('Veículo favorito', /ABC1D23/);
    expect(screen.getByText('Também é o favorito de Ana')).toBeInTheDocument();
    await click('Salvar');
    expect(mockData.saveUserReview).toHaveBeenCalledWith('1', { ...SAVED, vehicleId: '5' }, 'v1');
});

it('veículo que ficou indisponível aparece como pendência e não impede salvar o resto', async () => {
    mockData.searchVehicles.mockResolvedValue([]);
    await open({ ...BRUNO, missing: ['VEHICLE'] });
    expect(screen.getByText('Falta: veículo favorito')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Veículo favorito' })).toHaveTextContent('XYZ - Moto (indisponível)');
    fireEvent.change(screen.getByLabelText('Fim do expediente'), { target: { value: '17:00' } });
    await click('Salvar');
    expect(mockData.saveUserReview).toHaveBeenCalledWith('1', { ...SAVED, shiftEnd: '17:00' }, 'v1');
});

it('verificar o celular no meio mantém o que foi alterado', async () => {
    await open();
    fireEvent.change(screen.getByLabelText('Fim do expediente'), { target: { value: '17:00' } });
    fireEvent.change(screen.getByLabelText('Celular'), { target: { value: '51911112222' } });
    fireEvent.change(screen.getByLabelText('Código de 6 dígitos'), { target: { value: '123456' } });
    await click('Confirmar');
    expect(onSaved).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Fim do expediente')).toHaveValue('17:00');
    expect(screen.getByLabelText('Celular')).toHaveValue('(51) 91111-2222');
});

it('número alterado e não verificado avisa que ainda não vale', async () => {
    await open();
    expect(screen.queryByText(/só passa a valer/)).toBeNull();
    fireEvent.change(screen.getByLabelText('Celular'), { target: { value: '51911112222' } });
    expect(screen.getByText('O novo número só passa a valer depois de verificado.')).toBeInTheDocument();
});

it('fechar com alterações pede confirmação; sem alterações fecha direto', async () => {
    await open();
    await click('Fechar');
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText('Fim do expediente'), { target: { value: '17:00' } });
    await click('Fechar');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByText('O que você alterou não foi salvo.')).toBeInTheDocument();
    await click('Descartar');
    expect(onClose).toHaveBeenCalledTimes(2);
});

it('clicar fora não fecha; o voltar do Android fecha', async () => {
    await open();
    fireEvent.click(screen.getByRole('dialog').firstElementChild!);
    expect(onClose).not.toHaveBeenCalled();
    act(() => { runBackHandlers(); });
    expect(onClose).toHaveBeenCalledTimes(1);
});

it('em visita não troca de equipe; a equipe desativada atual continua visível', async () => {
    await open({ ...BRUNO, teamId: '3', inVisit: true });
    const team = screen.getByRole('combobox', { name: 'Equipe' });
    expect(team).toHaveTextContent('EQ-3 (desativada)');
    fireEvent.click(team);
    expect(screen.queryByRole('option', { name: /EQ-1/ })).toBeNull();
    expect(screen.getByText('Em visita: a equipe só pode mudar depois de encerrar.')).toBeInTheDocument();
});

it('trocar de equipe o único líder avisa', async () => {
    await open();
    choose('Equipe', /EQ-2/);
    expect(screen.getByText('EQ-1 ficará sem líder.')).toBeInTheDocument();
});

it('recusa do banco mostra a mensagem e mantém a ficha', async () => {
    mockData.saveUserReview.mockRejectedValue(new Error('Este veículo não está disponível na empresa.'));
    await open();
    await click('Salvar');
    expect(screen.getByRole('alert')).toHaveTextContent('Este veículo não está disponível na empresa.');
    expect(onClose).not.toHaveBeenCalled();
});

it('sem internet não deixa salvar', async () => {
    mockOnline = false;
    await open();
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Salvar e confirmar' })).toBeDisabled();
});

it('salvar de novo depois de faltar algo usa a versão devolvida', async () => {
    mockData.confirmUsersReview.mockResolvedValue([{ userId: '1', isConfirmed: false, missing: ['MOBILE'] }]);
    await open();
    await click('Salvar e confirmar');
    await click('Salvar');
    expect(mockData.saveUserReview.mock.calls.map(c => c[2])).toEqual(['v1', 'v1b']);
});

it('não anuncia confirmação que não aconteceu', async () => {
    mockData.confirmUsersReview.mockResolvedValue([{ userId: '1', isConfirmed: false, missing: [] }]);
    await open();
    await click('Salvar e confirmar');
    expect(screen.getByRole('alert')).toHaveTextContent('Dados salvos, mas não confirmados: a situação mudou, confira no quadro.');
    expect(mockToast.success).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
});

describe('Não possui celular', () => {
    const CAIO = reviewPerson('1', 'Caio', { missing: ['MOBILE'] });

    it('marcar esconde o número e a verificação, avisa que o número sai e grava a dispensa', async () => {
        await open(CAIO);
        fireEvent.click(screen.getByLabelText('Não possui celular'));
        expect(screen.queryByLabelText('Celular')).toBeNull();
        expect(screen.queryByLabelText('Código de 6 dígitos')).toBeNull();
        expect(screen.getByText('O número (51) 99999-8888 sai do cadastro ao salvar.')).toBeInTheDocument();
        await click('Salvar e confirmar');
        expect(mockData.saveUserReview).toHaveBeenCalledWith('1', expect.objectContaining({ hasNoMobile: true }), 'v1');
        expect(onClose).toHaveBeenCalled();
    });

    it('já marcado abre assim, e desmarcar devolve o campo do número', async () => {
        await open({ ...CAIO, missing: [], hasNoMobile: true, mobile: '' });
        expect(screen.getByLabelText('Não possui celular')).toBeChecked();
        expect(screen.queryByText(/sai do cadastro/)).toBeNull();
        fireEvent.click(screen.getByLabelText('Não possui celular'));
        expect(screen.getByLabelText('Celular')).toHaveValue('');
        await click('Salvar');
        expect(mockData.saveUserReview).toHaveBeenCalledWith('1', expect.objectContaining({ hasNoMobile: false }), 'v1');
    });

    it.each([['líder', { isTeamLeader: true }], ['celular já verificado', { missing: [] }]])('não aparece para %s', async (_label, over) => {
        await open({ ...CAIO, ...over });
        expect(screen.queryByLabelText('Não possui celular')).toBeNull();
    });
});
