import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

const mockCreateUser = jest.fn(async (..._args: unknown[]) => {});
jest.mock('../../services/dataService', () => ({
    dataService: {
        getTeamsByCompany: async () => [],
        getCompanyProfiles: async () => [],
        getCompanyById: async () => null,
        createUser: (...args: unknown[]) => mockCreateUser(...args),
    },
}));

import { UserForm } from './UserForm';

const LABEL = /Dia de referência da escala 12x36/;
const setShift = (start: string, end: string) => {
    fireEvent.change(screen.getByLabelText('Início do Turno'), { target: { value: start } });
    fireEvent.change(screen.getByLabelText('Fim do Turno'), { target: { value: end } });
};
const choose = (regime: string) => fireEvent.click(screen.getByLabelText(regime));
const save = async () => { await act(async () => { fireEvent.click(screen.getByText('Salvar Usuário')); }); };

beforeEach(async () => {
    jest.clearAllMocks();
    await act(async () => { render(<UserForm companyId="1" onSave={() => {}} onCancel={() => {}} />); });
});

describe('UserForm — regime de trabalho', () => {
    it('começa em segunda a sexta e só pede o dia de referência no 12x36', () => {
        expect(screen.getByLabelText('Segunda a sexta')).toBeChecked();
        setShift('07:00', '19:00');
        expect(screen.queryByLabelText(LABEL)).not.toBeInTheDocument();
        choose('12x36');
        expect(screen.getByLabelText(LABEL)).toBeInTheDocument();
    });

    it('não salva 12x36 sem o dia de referência', async () => {
        choose('12x36');
        await save();
        expect(screen.getByText('Informe o dia de referência da escala 12x36.')).toBeInTheDocument();
        expect(mockCreateUser).not.toHaveBeenCalled();
    });

    it('envia expediente, regime e dia de referência', async () => {
        setShift('19:00', '07:00');
        choose('12x36');
        fireEvent.change(screen.getByLabelText(LABEL), { target: { value: '2026-12-17' } });
        await save();
        expect(mockCreateUser.mock.calls[0][0]).toMatchObject({
            shiftStart: '19:00', shiftEnd: '07:00', workRegime: '12X36', shiftReferenceDate: '2026-12-17',
        });
    });
});
