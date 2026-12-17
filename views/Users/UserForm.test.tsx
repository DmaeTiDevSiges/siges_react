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
const save = async () => { await act(async () => { fireEvent.click(screen.getByText('Salvar Usuário')); }); };

beforeEach(async () => {
    jest.clearAllMocks();
    await act(async () => { render(<UserForm companyId="1" onSave={() => {}} onCancel={() => {}} />); });
});

describe('UserForm — escala 12x36', () => {
    it('só pede o dia de referência no expediente de 12h', () => {
        expect(screen.queryByLabelText(LABEL)).not.toBeInTheDocument();
        setShift('19:00', '07:00');
        expect(screen.getByLabelText(LABEL)).toBeInTheDocument();
    });

    it('não salva 12x36 sem o dia de referência', async () => {
        setShift('19:00', '07:00');
        await save();
        expect(screen.getByText('Informe o dia de referência da escala 12x36.')).toBeInTheDocument();
        expect(mockCreateUser).not.toHaveBeenCalled();
    });

    it('envia expediente e dia de referência', async () => {
        setShift('19:00', '07:00');
        fireEvent.change(screen.getByLabelText(LABEL), { target: { value: '2026-12-17' } });
        await save();
        expect(mockCreateUser.mock.calls[0][0]).toMatchObject({
            shiftStart: '19:00', shiftEnd: '07:00', shiftReferenceDate: '2026-12-17',
        });
    });
});
