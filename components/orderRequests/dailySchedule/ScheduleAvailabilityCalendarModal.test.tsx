import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ScheduleAvailabilityCalendarModal } from './ScheduleAvailabilityCalendarModal';

const mockStats = jest.fn();
const mockCalendar = jest.fn();
const mockLock = jest.fn();
const mockSave = jest.fn();
const mockSuccess = jest.fn();
const mockError = jest.fn();
jest.mock('sonner', () => ({
    toast: { success: (...a: unknown[]) => mockSuccess(...a), error: (...a: unknown[]) => mockError(...a) },
}));
jest.mock('../../../services/dataService', () => ({
    dataService: {
        getTeamShiftsStats: (...a: unknown[]) => mockStats(...a),
        getTeamShiftsCalendar: (...a: unknown[]) => mockCalendar(...a),
        getTeamShiftsMonthLock: (...a: unknown[]) => mockLock(...a),
        saveTeamShiftsCalendar: (...a: unknown[]) => mockSave(...a),
    },
}));
jest.mock('../../reports/TeamShiftsCalendarPDFButton', () => ({ TeamShiftsCalendarPDFButton: () => null }));

const team = { teamId: '1', teamName: 'Equipe A', normalShifts: 0, extraShifts: 0, visits: [] };
const entry = { teamId: '1', date: '2026-11-18', shiftType: 'TN' };
const onClose = jest.fn();
const onSaved = jest.fn();
const newClient = () => new QueryClient();
const open = (client = newClient()) => render(
    <QueryClientProvider client={client}>
        <ScheduleAvailabilityCalendarModal companyId="2" departmentId="5" date="2026-11-18" onClose={onClose} onSaved={onSaved} />
    </QueryClientProvider>
);
const cell = () => screen.findByRole('button', { name: /Equipe A, Qua 2026-11-18: TN/ });

beforeEach(() => {
    jest.clearAllMocks();
    mockStats.mockResolvedValue([team]);
    mockCalendar.mockResolvedValue([]);
    mockLock.mockResolvedValue(null);
    mockSave.mockResolvedValue(undefined);
});

describe('ScheduleAvailabilityCalendarModal', () => {
    it('carrega o mês do dia e destaca a coluna', async () => {
        open();
        await cell();
        expect(mockStats).toHaveBeenCalledWith('2', '5', 2026, 11, 1);
        expect(mockCalendar).toHaveBeenCalledWith('2026-11-01', '5');
        expect(mockLock).toHaveBeenCalledWith('2026-11-01', '5');
        expect(screen.getByText('Semana 4 de 6')).toBeTruthy();
        expect(screen.queryByText('Fechar mês')).toBeNull();
    });

    it('confirma e avisa a tela', async () => {
        open();
        fireEvent.click(await cell());
        fireEvent.click(screen.getByRole('button', { name: /CONFIRMAR/ }));
        await waitFor(() => expect(onClose).toHaveBeenCalled());
        expect(mockSave).toHaveBeenCalledWith('2026-11-01', '5', [entry]);
        expect(onSaved).toHaveBeenCalled();
        expect(mockSuccess).toHaveBeenCalledWith('Contagem diária salva e totais mensais atualizados.');
    });

    it('falha ao confirmar mantém o modal', async () => {
        mockSave.mockRejectedValue(new Error('Falhou'));
        open();
        fireEvent.click(await cell());
        fireEvent.click(screen.getByRole('button', { name: /CONFIRMAR/ }));
        expect((await screen.findByRole('alert')).textContent).toContain('Falhou');
        expect(onClose).not.toHaveBeenCalled();
        expect((await cell()).getAttribute('aria-pressed')).toBe('true');
    });

    it('mês fechado só consulta', async () => {
        mockLock.mockResolvedValue({ referenceMonth: '2026-11-01' });
        open();
        await cell();
        expect(screen.queryByRole('button', { name: /CONFIRMAR/ })).toBeNull();
        expect(screen.queryByRole('button', { name: 'Copiar calendário de outra competência' })).toBeNull();
        expect(document.querySelector('th[aria-current="date"]')).toBeTruthy();
    });

    it('erro na carga fecha com mensagem', async () => {
        mockCalendar.mockRejectedValue(new Error('sem permissão'));
        open();
        await waitFor(() => expect(onClose).toHaveBeenCalled());
        expect(mockError).toHaveBeenCalledWith('sem permissão');
        expect(screen.queryByText('Disponibilidade das Equipes')).toBeNull();
    });

    it('reabrir busca de novo', async () => {
        const client = newClient();
        const first = open(client);
        await cell();
        first.unmount();
        mockCalendar.mockResolvedValue([entry]);
        open(client);
        await waitFor(async () => expect((await cell()).getAttribute('aria-pressed')).toBe('true'));
        expect(mockCalendar).toHaveBeenCalledTimes(2);
    });
});
