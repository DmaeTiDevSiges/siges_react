import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UiVersionProvider } from '../../contexts/UiVersionContext';
import { ContractForm } from './ContractForm';

const mockGetFactors = jest.fn();
jest.mock('../../services/dataService', () => ({
    dataService: {
        getCompanies: jest.fn().mockResolvedValue([]),
        getClients: jest.fn().mockResolvedValue([]),
        getDepartmentsByCompany: jest.fn().mockResolvedValue([]),
        getContractAdFactors: (...args: unknown[]) => mockGetFactors(...args),
    },
}));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const renderForm = () => {
    const onSave = jest.fn();
    render(
        <UiVersionProvider>
            <ContractForm initialContract={{ id: '7', code: 'C1' }} onSave={onSave} onCancel={jest.fn()} />
        </UiVersionProvider>,
    );
    return onSave;
};

describe('ContractForm - A/D padrão', () => {
    beforeEach(() => jest.clearAllMocks());

    it('carrega e salva os três A/D', async () => {
        mockGetFactors.mockResolvedValue({ services: 0.9, materials: 1.15, km: 1 });
        const onSave = renderForm();
        await waitFor(() => expect(screen.getByLabelText('A/D serviços')).toHaveValue('0,9'));
        expect(screen.getByLabelText('A/D materiais')).toHaveValue('1,15');
        expect(screen.getByLabelText('A/D Km rodado')).toHaveValue('1');
        await userEvent.click(screen.getByRole('button', { name: /salvar/i }));
        await waitFor(() => expect(onSave).toHaveBeenCalled());
        expect(onSave.mock.calls[0][0]).toMatchObject({ adServicesFactor: 0.9, adMaterialsFactor: 1.15, adKmFactor: 1 });
    });

    it('falha ao ler o A/D não sobrescreve', async () => {
        mockGetFactors.mockRejectedValue(new Error('sem rede'));
        const onSave = renderForm();
        await screen.findByText(/não foi possível carregar o a\/d/i);
        expect(screen.getByLabelText('A/D serviços')).toBeDisabled();
        await userEvent.click(screen.getByRole('button', { name: /salvar/i }));
        await waitFor(() => expect(onSave).toHaveBeenCalled());
        const saved = onSave.mock.calls[0][0];
        expect(saved).not.toHaveProperty('adServicesFactor');
        expect(saved).not.toHaveProperty('adMaterialsFactor');
        expect(saved).not.toHaveProperty('adKmFactor');
    });
});
