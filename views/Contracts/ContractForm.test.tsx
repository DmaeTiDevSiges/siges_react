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
        for (const [label, text] of [['A/D serviços', '0,8'], ['A/D materiais', '1,1'], ['A/D Km rodado', '0,7']]) {
            await userEvent.clear(screen.getByLabelText(label));
            await userEvent.type(screen.getByLabelText(label), text);
        }
        await userEvent.click(screen.getByRole('button', { name: /salvar/i }));
        await waitFor(() => expect(onSave).toHaveBeenCalled());
        expect(onSave.mock.calls[0][0]).toMatchObject({ adServicesFactor: 0.8, adMaterialsFactor: 1.1, adKmFactor: 0.7 });
    });

    it('só envia o A/D que foi editado (não arredonda nem repropaga o gravado)', async () => {
        mockGetFactors.mockResolvedValue({ services: 0.853217, materials: 1, km: 1 });
        const onSave = renderForm();
        await waitFor(() => expect(screen.getByLabelText('A/D materiais')).toHaveValue('1'));
        await userEvent.clear(screen.getByLabelText('A/D materiais'));
        await userEvent.type(screen.getByLabelText('A/D materiais'), '1,2');
        await userEvent.click(screen.getByRole('button', { name: /salvar/i }));
        await waitFor(() => expect(onSave).toHaveBeenCalled());
        const saved = onSave.mock.calls[0][0];
        expect(saved.adMaterialsFactor).toBe(1.2);
        expect(saved).not.toHaveProperty('adServicesFactor');
        expect(saved).not.toHaveProperty('adKmFactor');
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

describe('ContractForm - descrição', () => {
    it('edita e salva a descrição do banco, sem o sufixo da empresa', async () => {
        mockGetFactors.mockResolvedValue({ services: 1, materials: 1, km: 1 });
        const onSave = jest.fn();
        render(
            <UiVersionProvider>
                <ContractForm
                    initialContract={{ id: '7', code: 'C1', description: 'Man Ind Agua (DMAE)', rawDescription: 'Man Ind Agua' }}
                    onSave={onSave}
                    onCancel={jest.fn()}
                />
            </UiVersionProvider>,
        );
        expect(screen.getByLabelText('Descrição / Observações')).toHaveValue('Man Ind Agua');
        await userEvent.click(screen.getByRole('button', { name: /salvar/i }));
        await waitFor(() => expect(onSave).toHaveBeenCalled());
        expect(onSave.mock.calls[0][0].description).toBe('Man Ind Agua');
    });
});
