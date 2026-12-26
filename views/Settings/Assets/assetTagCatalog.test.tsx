import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';

jest.mock('../../../services/dataService', () => ({
    dataService: {
        getAssetTags: jest.fn().mockResolvedValue([{ id: '3', code: 'B', description: 'Bombas', isAvailable: true }, { id: '6', code: 'P', description: 'Painéis', isAvailable: false }]),
        getAssetTagSubs: jest.fn().mockResolvedValue([{ id: '4', parentId: '3', code: 'B01', description: 'B01', isAvailable: true }]),
        updateAssetTag: jest.fn().mockResolvedValue({}),
        updateAssetTagSub: jest.fn().mockResolvedValue({}),
    },
}));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));

import { dataService } from '../../../services/dataService';
import { AssetTagsList } from './AssetTags/AssetTagsList';
import { AssetTagSubsList } from './AssetTagSubs/AssetTagSubsList';
import { AssetTagSubForm } from './AssetTagSubs/AssetTagSubForm';

const ds = dataService as unknown as Record<string, jest.Mock>;
const show = async (ui: React.ReactElement) => { render(ui); await act(async () => { }); };
const badge = (row: string) => {
    const card = screen.getByRole('heading', { name: row }).parentElement as HTMLElement;
    return within(card).getByText(/^(ativo|inativo)$/i);
};
const tap = async (el: HTMLElement) => { await act(async () => { fireEvent.click(el); }); };

beforeEach(() => jest.clearAllMocks());

describe.each([
    ['setor', () => <AssetTagsList onSelect={jest.fn()} onAdd={jest.fn()} />, 'Bombas', 'updateAssetTag', '3'],
    ['posição', () => <AssetTagSubsList onSelect={jest.fn()} onAdd={jest.fn()} />, 'B01', 'updateAssetTagSub', '4'],
])('desativar %s na lista', (_kind, ui, row, method, id) => {
    it('pede confirmação antes', async () => {
        await show(ui());
        await tap(badge(row));
        expect(ds[method]).not.toHaveBeenCalled();
        await tap(screen.getByRole('button', { name: 'Desativar' }));
        expect(ds[method]).toHaveBeenCalledWith(id, { isAvailable: false });
    });
    it('cancelar não muda nada', async () => {
        await show(ui());
        await tap(badge(row));
        await tap(screen.getByRole('button', { name: 'Cancelar' }));
        expect(ds[method]).not.toHaveBeenCalled();
    });
});

it('reativar setor não pede confirmação', async () => {
    await show(<AssetTagsList onSelect={jest.fn()} onAdd={jest.fn()} />);
    await tap(badge('Painéis'));
    expect(ds.updateAssetTag).toHaveBeenCalledWith('6', { isAvailable: true });
});

describe('Nova Posição', () => {
    it('abre sem setor escolhido e não deixa salvar assim', async () => {
        await show(<AssetTagSubForm onSave={jest.fn()} onCancel={jest.fn()} />);
        expect(screen.getAllByRole('combobox')[0]).toHaveTextContent('Selecione o setor...');
        expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    });
    it('editar mantém o setor gravado', async () => {
        await show(<AssetTagSubForm initialTagSub={{ id: '4', parentId: '6', code: 'x', description: 'x', isAvailable: true }} onSave={jest.fn()} onCancel={jest.fn()} />);
        expect(screen.getAllByRole('combobox')[0]).toHaveTextContent('Painéis');
    });
});
