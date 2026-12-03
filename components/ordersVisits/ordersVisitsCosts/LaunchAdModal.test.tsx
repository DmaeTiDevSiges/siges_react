import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UiVersionProvider } from '../../../contexts/UiVersionContext';
import { LaunchAdModal } from './LaunchAdModal';

const mockVisit = jest.fn();
const mockFactors = jest.fn();
jest.mock('../../../services/dataService', () => ({
    dataService: {
        getOrderVisitById: (...a: unknown[]) => mockVisit(...a),
        getContractAdFactors: (...a: unknown[]) => mockFactors(...a),
    },
}));

const open = (onConfirm = jest.fn().mockResolvedValue(undefined)) => {
    render(
        <UiVersionProvider>
            <LaunchAdModal isOpen visitId="1" kind="materials" itemLabel="Tubo" onClose={jest.fn()} onConfirm={onConfirm} />
        </UiVersionProvider>,
    );
    return onConfirm;
};
const field = () => screen.getByLabelText('A / D (fator)') as HTMLInputElement;
const incluir = () => screen.getByRole('button', { name: /^incluir$/i });

describe('LaunchAdModal', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockVisit.mockResolvedValue({ id: '1', contractId: '7' });
        mockFactors.mockResolvedValue({ services: 0.9, materials: 1.15, km: 0.8 });
    });

    it('sugere o A/D do contrato da visita', async () => {
        const onConfirm = open();
        await waitFor(() => expect(field()).toHaveValue('1,15'));
        expect(mockFactors).toHaveBeenCalledWith('7');
        expect(screen.getByText('Acréscimo 15%')).toBeInTheDocument();
        await userEvent.click(incluir());
        expect(onConfirm).toHaveBeenCalledWith(1.15);
    });

    it('envia o valor editado', async () => {
        const onConfirm = open();
        await waitFor(() => expect(field()).toHaveValue('1,15'));
        await userEvent.clear(field());
        await userEvent.type(field(), '0,85');
        await userEvent.click(incluir());
        expect(onConfirm).toHaveBeenCalledWith(0.85);
    });

    it('não confirma zero nem vazio', async () => {
        open();
        await waitFor(() => expect(field()).toHaveValue('1,15'));
        await userEvent.clear(field());
        expect(incluir()).toBeDisabled();
        await userEvent.type(field(), '0');
        expect(incluir()).toBeDisabled();
        await userEvent.type(field(), ',');
        expect(incluir()).toBeDisabled();
    });

    it('sem padrão disponível o campo fica vazio', async () => {
        mockFactors.mockRejectedValue(new Error('offline'));
        open();
        expect(await screen.findByText('Padrão do contrato indisponível. Informe o A/D.')).toBeInTheDocument();
        expect(field()).toHaveValue('');
        await userEvent.type(field(), '1');
        expect(incluir()).toBeEnabled();
    });

    it('visita sem contrato sugere 1', async () => {
        mockVisit.mockResolvedValue({ id: '1' });
        open();
        await waitFor(() => expect(field()).toHaveValue('1'));
    });

    it('toque duplo confirma uma vez', async () => {
        const onConfirm = open(jest.fn(() => new Promise<void>(() => undefined)));
        await waitFor(() => expect(field()).toHaveValue('1,15'));
        await userEvent.dblClick(incluir());
        expect(onConfirm).toHaveBeenCalledTimes(1);
    });
});
