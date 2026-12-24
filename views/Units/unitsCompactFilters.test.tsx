/** Busca de unidades: raio, filtros e campo de busca numa linha só, no estilo Novo. */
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
    getSystems: [{ id: '11', description: 'Bombeamento' }, { id: '12', description: 'Reservação' }],
    getUnitTypesParent: [{ id: '5', description: 'EBAT' }, { id: '6', description: 'ETA' }],
    getUnitsStatuses: [{ id: '3', description: 'Ativa' }, { id: '4', description: 'Inativa' }],
};
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, {
        get: (_t, name: string) => (mockCalls[name] ??= jest.fn(() => Promise.resolve(mockDefaults[name] ?? []))),
    }),
}));
jest.mock('../../services/offline/offlineConfig', () => ({ isOnline: () => true, isOfflineSupported: () => false }));
jest.mock('../../services/core/currentPositionService', () => ({ getCurrentPosition: () => Promise.resolve({ latitude: -30, longitude: -51 }) }));
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canSearch: () => true, canCreate: () => false }) }));
jest.mock('../../components/units/UnitCardListItem', () => ({ UnitCardListItem: () => null }));
jest.mock('../../components/reports/UnitsListPDFButton', () => ({ UnitsListPDFButton: () => null }));

import { UnitsSearch } from './UnitsSearch';

const user = { id: '1' } as never;
const button = (name: string | RegExp) => screen.queryByRole('button', { name });
const applied = () => JSON.parse(sessionStorage.getItem('units_applied_filters') ?? 'null');
const saved = (filters: object) => ['units_selected_filters', 'units_applied_filters'].forEach(k => sessionStorage.setItem(k, JSON.stringify(filters)));

beforeAll(() => {
    window.matchMedia = ((query: string) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as never;
});
beforeEach(() => {
    mockV2 = true;
    localStorage.clear();
    sessionStorage.clear();
    Object.values(mockCalls).forEach(m => m.mockClear());
});

it('estilo Atual mantém a barra de antes', async () => {
    mockV2 = false;
    render(<UnitsSearch currentUser={user} />);
    expect(await screen.findByText('RAIO (KM)')).toBeInTheDocument();
    expect(button(/^Filtros/)).toBeNull();
});

it('raio, Filtros e busca na mesma linha; o painel só tem filtros de unidade', async () => {
    render(<UnitsSearch currentUser={user} />);
    expect(await screen.findByRole('button', { name: 'Situação: Ativa' })).toBeInTheDocument();
    const row = button(/^Filtros/)!.parentElement!;
    expect(row).toContainElement(screen.getByPlaceholderText('Nome e/ou código'));
    expect(row).toContainElement(button('Raio: Todos'));
    fireEvent.click(button(/^Filtros/)!);
    const panel = await screen.findByRole('dialog', { name: 'Filtros' });
    const labels = within(panel).getAllByRole('button', { name: /: / }).map(b => b.getAttribute('aria-label')!.split(':')[0]);
    expect(labels).toEqual(['Sistema', 'Tipo unidade', 'Situação']);
});

it('sub-sistema salvo aparece pelo nome ao abrir a tela', async () => {
    saved({ systemParentId: ['1'], systemId: ['11'], unitTypeParentId: [], unitTypeId: [], statusId: ['3'] });
    render(<UnitsSearch currentUser={user} />);
    expect(await screen.findByRole('button', { name: 'Sub-sistema: Bombeamento' })).toBeInTheDocument();
});

it('tirar Sistema ou Situação passa a valer todos, sem barrar a busca', async () => {
    saved({ systemParentId: ['1'], systemId: [], unitTypeParentId: [], unitTypeId: [], statusId: ['3'] });
    render(<UnitsSearch currentUser={user} />);
    await screen.findByRole('button', { name: 'Sistema: Água' });
    fireEvent.click(button('Remover filtro Sistema')!);
    await waitFor(() => expect(applied().systemParentId).toEqual(['1', '2']));
    fireEvent.click(button('Remover filtro Situação')!);
    await waitFor(() => expect(applied().statusId).toEqual(['3', '4']));
    await waitFor(() => expect(mockCalls.getUnitsForSearch).toHaveBeenLastCalledWith('all'));
    expect(Object.keys(applied()).sort()).toEqual(['statusId', 'systemId', 'systemParentId', 'unitTypeId', 'unitTypeParentId']);
    expect(screen.queryByText(/Selecione ao menos/)).toBeNull();
});

it('raio liga pelo botão e desliga em "Sem raio"', async () => {
    render(<UnitsSearch currentUser={user} />);
    fireEvent.click(button('Raio: Todos')!);
    fireEvent.click(await screen.findByText('3 km'));
    expect(button('Raio: 3 km')).toBeInTheDocument();
    fireEvent.click(button('Raio: 3 km')!);
    fireEvent.click(await screen.findByText(/^Sem raio/));
    expect(button('Raio: Todos')).toBeInTheDocument();
});
