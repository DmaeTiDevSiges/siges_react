import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AssetAttributesBrandsScreen } from './AssetAttributesBrandsScreen';
import { assetAttributeGroupsService } from '../../../../services/assets/assetAttributeGroupsService';

jest.mock('../../../../services/assets/assetAttributeGroupsService', () => ({
    assetAttributeGroupsService: {
        getGroups: jest.fn(),
        getOptionsByGroup: jest.fn(),
        createGroup: jest.fn(),
        updateGroup: jest.fn(),
        deleteGroup: jest.fn(),
        createOption: jest.fn(),
        updateOption: jest.fn(),
        deleteOption: jest.fn(),
    },
}));

const service = assetAttributeGroupsService as jest.Mocked<typeof assetAttributeGroupsService>;

const abrirMarcas = async () => {
    const user = userEvent.setup();
    render(<AssetAttributesBrandsScreen />);
    await user.click(await screen.findByText('Marcas'));
    await screen.findByText('ABS');
    return user;
};

describe('AssetAttributesBrandsScreen', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        service.getGroups.mockResolvedValue([{ id: 'g1', group: 'Marcas' }] as any);
        service.getOptionsByGroup.mockResolvedValue([
            { id: 'o1', group: 'ABS' },
            { id: 'o2', group: 'ARNO', description: 'Elétrica' },
        ] as any);
    });

    it('filtra as opções por nome ou descrição, ignorando acentos', async () => {
        const user = await abrirMarcas();

        await user.type(screen.getByRole('textbox', { name: /pesquisar/i }), 'eletrica');

        expect(screen.getByText('ARNO')).toBeTruthy();
        expect(screen.queryByText('ABS')).toBeNull();
    });

    it('cadastra uma opção pelo modal', async () => {
        service.createOption.mockResolvedValue({ id: 'o3', group: 'BBL' } as any);
        const user = await abrirMarcas();

        expect(screen.queryByRole('dialog')).toBeNull();
        await user.click(screen.getByRole('button', { name: 'Nova opção' }));
        await user.type(screen.getByLabelText(/^Nome/), 'BBL{Enter}');

        expect(service.createOption).toHaveBeenCalledWith('g1', 'BBL', undefined);
        expect(await screen.findByText('BBL')).toBeTruthy();
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('edita uma opção pelo modal', async () => {
        service.updateOption.mockResolvedValue(undefined as any);
        const user = await abrirMarcas();

        await user.click(screen.getAllByRole('button', { name: 'Editar opção' })[0]);
        const nome = screen.getByLabelText(/^Nome/);
        await user.clear(nome);
        await user.type(nome, 'ABS NOVA');
        await user.click(screen.getByRole('button', { name: 'Salvar' }));

        expect(service.updateOption).toHaveBeenCalledWith('o1', 'ABS NOVA', undefined);
        expect(await screen.findByText('ABS NOVA')).toBeTruthy();
    });

    it('cadastra e edita um grupo pelo mesmo modal', async () => {
        service.createGroup.mockResolvedValue({ id: 'g2', group: 'Polos' } as any);
        service.updateGroup.mockResolvedValue(undefined as any);
        const user = await abrirMarcas();

        await user.click(screen.getByRole('button', { name: 'Novo grupo' }));
        await user.type(screen.getByLabelText(/^Nome/), 'Polos{Enter}');
        expect(service.createGroup).toHaveBeenCalledWith('Polos', undefined);
        await screen.findByText('Polos');

        await user.click(screen.getAllByRole('button', { name: 'Editar grupo' })[0]);
        await user.type(screen.getByLabelText('Descrição'), 'Fabricante{Enter}');
        expect(service.updateGroup).toHaveBeenCalledWith('g1', 'Marcas', 'Fabricante');
    });
});
