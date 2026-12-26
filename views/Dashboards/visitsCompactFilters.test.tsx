/** Visitas no estilo Novo: contrato escolhido no painel só vale ao aplicar. */
import React from 'react';
import { act, fireEvent, render as rtlRender, screen, waitFor, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../../services/core/queryClient';

const render = (ui: React.ReactElement) => rtlRender(<QueryClientProvider client={createQueryClient()}>{ui}</QueryClientProvider>);

let mockV2 = true;
jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: mockV2, hideValues: false }) }));
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: () => true }) }));
const mockCalls: Record<string, jest.Mock> = {};
const mockContracts = [{ id: '1', description: 'Contrato A', clientId: 'c1' }, { id: '2', description: 'Contrato B', clientId: 'c2' }];
const mockDefaults: Record<string, () => unknown> = {
    getContractsForVisitsDashboard: () => Promise.resolve(mockContracts),
    getOrderTypes: () => Promise.resolve([{ id: '10', description: 'Corretiva' }, { id: '11', description: 'Preventiva' }]),
    getSystemsParent: () => Promise.resolve([{ id: '5', description: 'Água' }, { id: '6', description: 'Esgoto' }]),
    getOrdersVisitsDashboardSummary: () => Promise.resolve({ ...jest.requireActual('../../utils/visitsDashboardSummary').EMPTY_VISITS_SUMMARY }),
    isUserContractManager: () => Promise.resolve(false),
};
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, {
        get: (_t, name: string) => {
            mockCalls[name] ??= jest.fn(() => {
                if (name in mockDefaults) return mockDefaults[name]();
                if (name.startsWith('subscribe')) return { unsubscribe: jest.fn() };
                return Promise.resolve(Object.assign([], { data: [], count: 0 }));
            });
            return mockCalls[name];
        },
    }),
}));
jest.mock('../../services/core/supabase', () => ({ supabase: {} }));
const mockToastError = jest.fn();
jest.mock('sonner', () => ({ toast: { error: (...a: unknown[]) => mockToastError(...a), success: jest.fn(), info: jest.fn() } }));
jest.mock('@react-pdf/renderer', () => ({ StyleSheet: { create: (s: unknown) => s }, Font: { register: () => {} }, pdf: () => ({}), Document: () => null, Page: () => null, Text: () => null, View: () => null, Image: () => null, Svg: () => null, Path: () => null, Circle: () => null, Rect: () => null, Line: () => null, G: () => null, Link: () => null }));
jest.mock('../../components/reports/VisitsListPDFButton', () => ({ VisitsListPDFButton: () => null }));
jest.mock('../../components/reports/VisitsListExcelButton', () => ({ VisitsListExcelButton: () => null }));
jest.mock('../../components/reports/AssetMovementsDocument', () => ({ AssetMovementsDocument: () => null }));
const mockScope = { clientIds: undefined, scopeReady: true };
jest.mock('../../hooks/useClientScope', () => ({ useClientScope: () => mockScope }));

import { OrdersVisitsDashboardAdmin } from './OrdersVisitsDashboardAdmin';

const user = { id: '3', companyId: '1', departmentId: '1', isAdminSuper: true } as never;
const summaryCalls = () => mockCalls.getOrdersVisitsDashboardSummary.mock.calls;
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
const open = async () => {
    render(<OrdersVisitsDashboardAdmin currentUser={user} onSelectVisit={jest.fn()} />);
    await screen.findByRole('button', { name: 'Contrato: Contrato A' });
    await waitFor(() => expect(summaryCalls().length).toBeGreaterThan(0));
    await settle();
    summaryCalls().length = 0;
};
const panel = () => screen.queryByRole('dialog', { name: 'Filtros' });
const inPanel = (name: string | RegExp) => within(panel()!).getByRole('button', { name });
const pickContractB = () => {
    fireEvent.click(inPanel('Contrato: Contrato A'));
    const dialog = within(screen.getByRole('dialog', { name: 'Filtrar por Contrato' }));
    fireEvent.click(dialog.getByText('Contrato A'));
    fireEvent.click(dialog.getByText('Contrato B'));
    fireEvent.click(dialog.getByRole('button', { name: 'Confirmar' }));
};

beforeAll(() => {
    window.matchMedia = ((query: string) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as never;
    window.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} } as never;
});
beforeEach(() => {
    mockV2 = true;
    localStorage.clear();
    sessionStorage.clear();
    mockToastError.mockClear();
    Object.values(mockCalls).forEach(m => m.mockClear());
    const filters = JSON.stringify({ orderTypeId: ['10'], systemParentId: ['5'] });
    localStorage.setItem('advancedOrdersFilters', filters);
    localStorage.setItem('appliedOrdersFilters', filters);
});

it('estilo Atual: barra e "Filtrar" continuam', async () => {
    mockV2 = false;
    render(<OrdersVisitsDashboardAdmin currentUser={user} onSelectVisit={jest.fn()} />);
    expect(await screen.findByText('Filtrar')).toBeInTheDocument();
    expect(screen.getByText('EQ.RESPONSAVEL')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Filtros, / })).toBeNull();
});

it('estilo Novo: linha compacta com período, sem a barra', async () => {
    await open();
    expect(screen.getByRole('button', { name: 'Filtros, 3 em uso' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Período: / })).toBeInTheDocument();
    expect(screen.queryByText('Filtrar')).toBeNull();
    expect(screen.queryByText('EQ.RESPONSAVEL')).toBeNull();
});

it('trocar o contrato no painel e fechar: nenhuma consulta e contrato anterior', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: /^Filtros/ }));
    pickContractB();
    expect(inPanel('Contrato: Contrato B')).toBeInTheDocument();
    fireEvent.click(inPanel('Fechar'));
    await settle();
    expect(summaryCalls()).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Contrato: Contrato A' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Filtros/ }));
    expect(inPanel('Contrato: Contrato A')).toBeInTheDocument();
});

it('trocar o contrato no painel e aplicar: consulta uma vez, com o contrato novo', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: /^Filtros/ }));
    pickContractB();
    fireEvent.click(inPanel('Aplicar filtros'));
    await settle();
    expect(panel()).toBeNull();
    expect(summaryCalls()).toHaveLength(1);
    expect(summaryCalls()[0][0].filters.contractId).toEqual(['2']);
    expect(screen.getByRole('button', { name: 'Contrato: Contrato B' })).toBeInTheDocument();
});

it('esvaziar o contrato no painel: avisa e continua aberto', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: /^Filtros/ }));
    fireEvent.click(inPanel('Contrato: Contrato A'));
    const dialog = within(screen.getByRole('dialog', { name: 'Filtrar por Contrato' }));
    fireEvent.click(dialog.getByText('Contrato A'));
    fireEvent.click(dialog.getByRole('button', { name: 'Confirmar' }));
    fireEvent.click(inPanel('Aplicar filtros'));
    expect(mockToastError).toHaveBeenCalledWith('Selecione ao menos um contrato para filtrar');
    expect(panel()).not.toBeNull();
});

it('remover pela etiqueta não aplica escolhas antigas do rascunho', async () => {
    localStorage.setItem('advancedOrdersFilters', JSON.stringify({ orderTypeId: ['10'], systemParentId: ['5'], unitId: ['9'], assetTagId: ['4'] }));
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Remover filtro Tipo OS' }));
    await settle();
    expect(summaryCalls()).toHaveLength(1);
    expect(summaryCalls()[0][0].filters).toEqual(expect.objectContaining({ orderTypeId: [], systemParentId: ['5'], unitId: [], assetTagId: [], contractId: ['1'] }));
});

it('remover Sistema marca todos e a etiqueta some', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Remover filtro Sistema' }));
    await settle();
    expect(summaryCalls().at(-1)![0].filters.systemParentId).toEqual(['5', '6']);
    expect(screen.queryByRole('button', { name: 'Remover filtro Sistema' })).toBeNull();
});

describe('contrato compartilhado com as outras telas de Gestão', () => {
    const save = (contractId: string[]) => ['advancedOrdersFilters', 'appliedOrdersFilters']
        .forEach(key => localStorage.setItem(key, JSON.stringify({ contractId, orderTypeId: ['10'] })));
    const saved = (key = 'appliedOrdersFilters') => JSON.parse(localStorage.getItem(key)!).contractId;

    it('abre com o contrato escolhido em outra tela, não com o último usado aqui', async () => {
        localStorage.setItem('visits_dashboard_contract_id', JSON.stringify(['1']));
        save(['2']);
        render(<OrdersVisitsDashboardAdmin currentUser={user} onSelectVisit={jest.fn()} />);
        expect(await screen.findByRole('button', { name: 'Contrato: Contrato B' })).toBeInTheDocument();
        await waitFor(() => expect(summaryCalls().at(-1)?.[0].filters.contractId).toEqual(['2']));
    });

    it('contrato aplicado aqui vale para as outras telas', async () => {
        save(['1']);
        await open();
        fireEvent.click(screen.getByRole('button', { name: /^Filtros/ }));
        pickContractB();
        expect(saved()).toEqual(['1']);
        fireEvent.click(inPanel('Aplicar filtros'));
        await settle();
        expect(saved()).toEqual(['2']);
        expect(saved('advancedOrdersFilters')).toEqual(['2']);
        expect(summaryCalls()).toHaveLength(1);
    });

    it('contrato sem acesso aqui não se perde ao aplicar outro filtro', async () => {
        save(['1', '99']);
        await open();
        fireEvent.click(screen.getByRole('button', { name: 'Remover filtro Tipo OS' }));
        await settle();
        expect(summaryCalls()[0][0].filters.contractId).toEqual(['1']);
        expect(saved()).toEqual(['1', '99']);
    });

    it('nenhum contrato compartilhado disponível: usa o primeiro, sem mudar as outras telas', async () => {
        save(['99']);
        await open();
        expect(saved()).toEqual(['99']);
    });
});
