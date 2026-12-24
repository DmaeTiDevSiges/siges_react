import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../../services/core/queryClient';

let mockV2 = true;
let mockCanCreate = true;
const mockGetMaterials = jest.fn();
const mockGetStatuses = jest.fn(async () => [{ id: 1, code: 'A', description: 'Ativo' }, { id: 2, code: 'D', description: 'Descontinuado' }]);
jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: mockV2 }) }));
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canSearch: () => true, canCreate: () => mockCanCreate }) }));
jest.mock('../../views/Settings/Materials/MaterialImportModal', () => ({ MaterialImportModal: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <p>importação aberta</p> : null) }));
jest.mock('../../services/dataService', () => ({
    dataService: {
        getMaterialProviderCompanies: async () => [{ id: '1', name: 'DMAE' }, { id: '2', name: 'Prefeitura' }],
        getMaterialsStatuses: () => mockGetStatuses(),
        getMaterials: (...args: unknown[]) => mockGetMaterials(...args),
        getWarehouseMaterialsByIds: async () => ({}),
        getActivePurchasesMaterialIds: async () => ({}),
    },
}));

import { MaterialsSearch } from '../../views/Settings/Materials/MaterialsSearch';

const onAdd = jest.fn();
const open = async () => {
    render(<QueryClientProvider client={createQueryClient()}><MaterialsSearch currentUser={{ id: '1', companyId: '1' } as never} onAdd={onAdd} /></QueryClientProvider>);
    await waitFor(() => expect(mockGetStatuses).toHaveBeenCalled());
    if (mockV2) await screen.findByRole('button', { name: /^Empresa: / });
    else await screen.findByRole('button', { name: 'Ativo' });
};

beforeAll(() => {
    window.matchMedia = ((query: string) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as never;
});
beforeEach(() => {
    mockV2 = true;
    mockCanCreate = true;
    onAdd.mockClear();
    mockGetMaterials.mockReset().mockResolvedValue({ materials: [], total: 0 });
});

it('estilo Atual mantém a barra de antes', async () => {
    mockV2 = false;
    await open();
    expect(screen.queryByRole('button', { name: /^Filtros/ })).toBeNull();
});

it('sem permissão de cadastro não mostra Novo nem Importar', async () => {
    mockCanCreate = false;
    await open();
    expect(screen.queryByRole('button', { name: 'Novo' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Importar' })).toBeNull();
});

it('Novo e Importar abrem o cadastro e a importação', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Novo' }));
    expect(onAdd).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Importar' }));
    expect(screen.getByText('importação aberta')).toBeInTheDocument();
});

const searchFor = async (text: string) => {
    const input = screen.getByPlaceholderText('Buscar material...');
    fireEvent.change(input, { target: { value: text } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await screen.findByText('Nenhum material encontrado');
};
/** Situação, texto e empresa da última busca. */
const lastSearch = () => { const args = mockGetMaterials.mock.calls.at(-1)!; return [args[0], args[1], args[5]]; };

it('sem texto não busca; com texto usa a empresa do usuário', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    expect(mockGetMaterials).not.toHaveBeenCalled();
    await searchFor('tubo');
    expect(lastSearch()).toEqual(['all', 'tubo', '1']);
});

it('painel: empresa e situação só valem ao aplicar, numa busca só', async () => {
    await open();
    await searchFor('tubo');
    // A tela refaz a última busca ao reabrir: conta só a partir daqui.
    mockGetMaterials.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Filtros, 1 em uso' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Filtros' })).getByRole('button', { name: 'Situação: Todos' }));
    fireEvent.click(await screen.findByRole('radio', { name: /Ativo/ }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Filtros' })).getByRole('button', { name: 'Empresa: DMAE' }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Prefeitura' }));
    expect(mockGetMaterials).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar filtros' }));
    await waitFor(() => expect(mockGetMaterials).toHaveBeenCalledTimes(1));
    expect(lastSearch()).toEqual([1, 'tubo', '2']);
    expect(await screen.findByRole('button', { name: 'Filtros, 2 em uso' })).toBeInTheDocument();
});

it('fechar o painel descarta; etiqueta aplica na hora e a empresa não pode ser removida', async () => {
    await open();
    // Lembra a empresa e a situação da busca anterior.
    fireEvent.click(screen.getByRole('button', { name: /^Filtros/ }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Filtros' })).getByRole('button', { name: 'Situação: Ativo' }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Descontinuado' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Filtros' })).getByRole('button', { name: 'Fechar' }));
    expect(screen.queryByRole('button', { name: 'Situação: Descontinuado' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Remover filtro Situação' }));
    await waitFor(() => expect(lastSearch()).toEqual(['all', 'tubo', '2']));
    expect(screen.queryByRole('button', { name: 'Remover filtro Empresa' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Empresa: Prefeitura' }));
    fireEvent.click(await screen.findByRole('radio', { name: 'DMAE' }));
    await waitFor(() => expect(lastSearch()).toEqual(['all', 'tubo', '1']));
});
