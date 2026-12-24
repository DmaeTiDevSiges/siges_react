/** Busca de ativos: linha compacta de filtros só no estilo Novo. */
import React from 'react';
import { fireEvent, render as rtlRender, screen, waitFor, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../../services/core/queryClient';

const render = (ui: React.ReactElement) => rtlRender(<QueryClientProvider client={createQueryClient()}>{ui}</QueryClientProvider>);

let mockV2 = true;
jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: mockV2, hideValues: false }) }));
const mockCalls: Record<string, jest.Mock> = {};
const mockDefaults: Record<string, unknown> = {
    getSystemsParent: [{ id: '1', description: 'Água' }, { id: '2', description: 'Esgoto' }],
    getAssetsTags: [{ id: '3', description: 'Elétrica' }, { id: '4', description: 'Mecânica' }],
    getAssetTypes: [{ id: '10', description: 'Bomba' }, { id: '11', description: 'Motor' }],
    getAssetStatuses: [{ id: '20', description: 'Operando' }, { id: '21', description: 'Parado' }],
};
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, {
        get: (_t, name: string) => (mockCalls[name] ??= jest.fn(() => Promise.resolve(mockDefaults[name] ?? []))),
    }),
}));
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canSearch: () => true, canCreate: () => false }) }));
jest.mock('../../utils/scanner', () => ({ IS_NATIVE: false, scanBarcode: jest.fn() }));
jest.mock('../../components/ui/BarcodeScannerModal', () => ({ BarcodeScannerModal: () => null }));
jest.mock('../../components/assets/AssetCard', () => ({ AssetCard: () => null }));
jest.mock('../../components/reports/AssetsSearchPDFButton', () => ({ AssetsSearchPDFButton: () => null }));
jest.mock('../../components/reports/AssetsSearchExcelButton', () => ({ AssetsSearchExcelButton: () => null }));

import { AssetsSearch } from './AssetsSearch';

const button = (name: string | RegExp) => screen.queryByRole('button', { name });
const lastFilters = () => mockCalls.getFilteredAssets.mock.calls.at(-1)![0];
const saved = (filters: object) => localStorage.setItem('assets_filters', JSON.stringify(filters));

beforeAll(() => {
    window.matchMedia = ((query: string) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as never;
});
beforeEach(() => {
    mockV2 = true;
    localStorage.clear();
    Object.values(mockCalls).forEach(m => m.mockClear());
});

it('estilo Atual mantém a barra de antes', async () => {
    mockV2 = false;
    render(<AssetsSearch />);
    expect(await screen.findByText('SITUAÇÃO')).toBeInTheDocument();
    expect(button(/^Filtros/)).toBeNull();
});

it('todas as situações marcadas não viram etiqueta nem contam', async () => {
    render(<AssetsSearch />);
    await waitFor(() => expect(JSON.parse(localStorage.getItem('assets_filters')!).statusId).toEqual(['20', '21']));
    expect(button('Filtros')).toBeInTheDocument();
    expect(screen.queryByText('SITUAÇÃO')).toBeNull();
});

it('o painel só tem filtros de ativo', async () => {
    render(<AssetsSearch />);
    fireEvent.click(button('Filtros')!);
    const panel = await screen.findByRole('dialog', { name: 'Filtros' });
    const labels = within(panel).getAllByRole('button', { name: /: / }).map(b => b.getAttribute('aria-label')!.split(':')[0]);
    expect(labels).toEqual(['Sistema', 'Tipo unidade', 'Unidades', 'Setores', 'Tipo', 'Situação']);
});

it('✕ da etiqueta busca de novo, com as chaves da busca de ativos', async () => {
    saved({ tagId: ['3'], typeId: ['10'], statusId: ['20'] });
    render(<AssetsSearch />);
    expect(await screen.findByRole('button', { name: 'Setores: Elétrica' })).toBeInTheDocument();
    fireEvent.click(button('Remover filtro Tipo')!);
    await waitFor(() => expect(mockCalls.getFilteredAssets).toHaveBeenCalled());
    expect(lastFilters()).toEqual(expect.objectContaining({ tagId: ['3'], typeId: [], statusId: ['20'] }));
    expect(lastFilters()).not.toHaveProperty('assetTagId');
    expect(lastFilters()).not.toHaveProperty('contractId');
    expect(button('Remover filtro Tipo')).toBeNull();
});

it('tirar o último filtro sem termo: a etiqueta sai, não busca e avisa', async () => {
    saved({ typeId: ['10'], statusId: ['20'] });
    render(<AssetsSearch />);
    await screen.findByRole('button', { name: 'Tipo: Bomba' });
    fireEvent.click(button('Remover filtro Tipo')!);
    expect(await screen.findByText(/Informe um termo de busca/)).toBeInTheDocument();
    expect(button('Remover filtro Tipo')).toBeNull();
    expect(button('Situação: Operando')).toBeInTheDocument();
    expect(mockCalls.getFilteredAssets ? mockCalls.getFilteredAssets.mock.calls.length : 0).toBe(0);
});

it('busca fica na mesma linha do botão Filtros', async () => {
    saved({ typeId: ['10'] });
    render(<AssetsSearch />);
    const input = await screen.findByPlaceholderText(/^Código/);
    expect(button(/^Filtros/)!.parentElement).toContainElement(input);
    fireEvent.change(input, { target: { value: 'bomba' } });
    fireEvent.click(button('Buscar')!);
    await waitFor(() => expect(lastFilters()).toEqual(expect.objectContaining({ search: 'bomba', typeId: ['10'] })));
});
