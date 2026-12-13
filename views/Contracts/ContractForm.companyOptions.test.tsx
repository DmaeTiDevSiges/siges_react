import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UiVersionProvider } from '../../contexts/UiVersionContext';

jest.mock('../../services/dataService', () => ({
    dataService: {
        getCompanies: jest.fn().mockResolvedValue([
            { id: '1', name: 'Alfa Ltda', status: 'active' },
            { id: '2', name: 'Beta SA', status: 'active' },
            { id: '3', name: 'Gama Inativa', status: 'inactive' },
        ]),
        getClients: jest.fn().mockResolvedValue([]),
        getDepartmentsByCompany: jest.fn().mockResolvedValue([]),
        getContractAdFactors: jest.fn().mockResolvedValue({ services: 1, materials: 1, km: 1 }),
    },
}));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

import { ContractForm } from './ContractForm';

jest.setTimeout(20000);

/** Abre o select pelo nome e devolve o texto das opções visíveis na lista. */
const optionsOf = async (name: RegExp) => {
    await userEvent.click(screen.getByRole('combobox', { name }));
    const list = await screen.findByRole('listbox');
    return within(list).getAllByRole('option').map(o => (o.textContent ?? '').replace(/check$/, '').trim());
};

describe('ContractForm: opções de Empresa Contratante e Parceiro', () => {
    it('Empresa Contratante usa as mesmas condições do Parceiro: todas as ativas, inclusive a escolhida como parceiro', async () => {
        render(
            <UiVersionProvider>
                <ContractForm initialContract={{ id: '7', code: 'C1', providerCompanyId: '2' }} onSave={jest.fn()} onCancel={jest.fn()} />
            </UiVersionProvider>,
        );
        await waitFor(() => expect(screen.getByRole('combobox', { name: /^Parceiro/ })).toHaveTextContent('Beta SA'));

        const contratante = await optionsOf(/Empresa Contratante/);
        expect(contratante).toEqual(expect.arrayContaining(['Alfa Ltda', 'Beta SA']));
        expect(contratante).not.toContain('Gama Inativa');
    });

    it('Parceiro e Empresa Contratante listam exatamente as mesmas empresas', async () => {
        render(
            <UiVersionProvider>
                <ContractForm initialContract={{ id: '7', code: 'C1', providerCompanyId: '2' }} onSave={jest.fn()} onCancel={jest.fn()} />
            </UiVersionProvider>,
        );
        await waitFor(() => expect(screen.getByRole('combobox', { name: /^Parceiro/ })).toHaveTextContent('Beta SA'));
        const contratante = await optionsOf(/Empresa Contratante/);
        await userEvent.keyboard('{Escape}');
        const parceiro = await optionsOf(/^Parceiro/);
        const real = (xs: (string | undefined)[]) => xs.filter(x => x && !/^Selecione/.test(x)).sort();
        expect(real(contratante)).toEqual(real(parceiro));
    });
});
