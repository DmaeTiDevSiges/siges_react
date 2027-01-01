import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const ALL = ['dashboard_central', 'dashboard_orders', 'dashboard_orders_visits', 'dashboard_units_assets_tags', 'dashboard_materials', 'dashboard_orders_budgets', 'orders_daily_schedule'];
let mockAllowed: string[] = ALL;
let mockWide = true;
const mockData = {
    getCentralOverdueOrders: jest.fn(), getCentralUnavailableAssets: jest.fn(), getCentralVisitsToApprove: jest.fn(), getCentralMaterialsBelowMin: jest.fn(),
    getCentralBudgetsWaiting: jest.fn(), getCentralSchedule: jest.fn(), getCentralVisitsInProgress: jest.fn(),
};
jest.mock('../../services/dataService', () => ({ dataService: mockData }));
jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: true, hideValues: false }) }));
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: (k: string) => mockAllowed.includes(k), loading: false }) }));
jest.mock('../../hooks/useMediaQuery', () => ({ useMediaQuery: () => mockWide }));

import type { User } from '../../types';
import { ManagementCentralScreen } from './ManagementCentralScreen';

const on = { onOpenOrder: jest.fn(), onOpenVisit: jest.fn(), onOpenPanel: jest.fn() };
const open = async () => {
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <ManagementCentralScreen currentUser={{ id: '1' } as User} {...on} />
        </QueryClientProvider>,
    );
    await act(async () => { await Promise.resolve(); });
};
const alert = (name: RegExp) => screen.findByRole('button', { name });

beforeEach(() => {
    jest.clearAllMocks();
    mockAllowed = ALL;
    mockWide = true;
    mockData.getCentralOverdueOrders.mockResolvedValue({
        total: 25, highPriority: 1, withoutDate: 2,
        items: Array.from({ length: 20 }, (_, i) => ({ id: String(i + 1), mask: `OS-${i + 1}`, unit: 'Estação', services: 'Revisão', priorityCode: 'AT', days: 60 - i })),
    });
    mockData.getCentralUnavailableAssets.mockResolvedValue({ total: 1, items: [{ id: '4', position: 'Bomba 02', unit: 'Elevatória', reason: 'Motor', days: 12 }] });
    mockData.getCentralVisitsToApprove.mockResolvedValue([{ id: '77', mask: 'V-77', unit: 'Reservatório', leader: 'Ana', stage: 'technical', since: null }]);
    mockData.getCentralMaterialsBelowMin.mockResolvedValue([]);
    mockData.getCentralBudgetsWaiting.mockResolvedValue([{ id: '3', orderId: '90', orderMask: 'OS-90', description: 'Motor', total: 100 }]);
    mockData.getCentralSchedule.mockResolvedValue({ total: 4, done: 1, running: 1, suspended: 0, pending: 2 });
    mockData.getCentralVisitsInProgress.mockResolvedValue([{ id: '88', unit: 'Central', teamKey: 't1', startedAt: '2020-01-01T08:00:00' }]);
});
const clear = () => {
    mockData.getCentralOverdueOrders.mockResolvedValue({ total: 0, highPriority: 0, withoutDate: 0, items: [] });
    mockData.getCentralUnavailableAssets.mockResolvedValue({ total: 0, items: [] });
    mockData.getCentralVisitsToApprove.mockResolvedValue([]);
    mockData.getCentralBudgetsWaiting.mockResolvedValue([]);
};

it('soma os alertas, esconde o zerado e abre o primeiro ao lado', async () => {
    await open();
    expect(await screen.findByText('28 itens precisam de você')).toBeInTheDocument();
    expect(screen.queryByText('Materiais no mínimo ou abaixo')).not.toBeInTheDocument();
    expect(screen.getByText('Bomba 02')).toBeInTheDocument();
    expect(screen.getByText('2 OS abertas não têm data de autorização e não entram nesta conta.')).toBeInTheDocument();
    expect(mockData.getCentralOverdueOrders).toHaveBeenCalledWith(30);
});

it('OS, visita, orçamento e painel abrem no lugar certo', async () => {
    await open();
    fireEvent.click(await alert(/^OS atrasadas/));
    expect(screen.getByText('Mostrando 20 de 25')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^OS-1\b/ }));
    expect(on.onOpenOrder).toHaveBeenLastCalledWith('1', undefined);
    fireEvent.click(screen.getByRole('button', { name: "Abrir OS's" }));
    expect(on.onOpenPanel).toHaveBeenCalledWith('orders');
    fireEvent.click(await alert(/^Visitas aguardando/));
    fireEvent.click(screen.getByRole('button', { name: /^Reservatório/ }));
    expect(on.onOpenVisit).toHaveBeenCalledWith('77');
    fireEvent.click(await alert(/^Orçamentos aguardando/));
    fireEvent.click(screen.getByRole('button', { name: /^Motor/ }));
    expect(on.onOpenOrder).toHaveBeenLastCalledWith('90', 'Orçamentos');
});

it('filtra por área', async () => {
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'Serviços: 26' }));
    const list = screen.getByRole('region', { name: 'Precisa de você' });
    expect(within(list).queryByText('Ativos indisponíveis')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Materiais: 0' }));
    expect(screen.getByText('Materiais: nada pendente')).toBeInTheDocument();
});

it('tudo verificado e zerado: operação em dia', async () => {
    clear();
    await open();
    expect(await screen.findByText('Operação em dia')).toBeInTheDocument();
    expect(screen.getByText('Nada pendente agora')).toBeInTheDocument();
});

it('uma falha nunca vira "em dia", e dá para tentar de novo', async () => {
    clear();
    mockData.getCentralUnavailableAssets.mockRejectedValueOnce(new Error('sem rede'));
    await open();
    const retry = await screen.findByRole('button', { name: 'Tentar de novo: Ativos indisponíveis' });
    expect(screen.getByText('Não foi possível verificar tudo')).toBeInTheDocument();
    expect(screen.queryByText('Operação em dia')).not.toBeInTheDocument();
    fireEvent.click(retry);
    expect(await screen.findByText('Operação em dia')).toBeInTheDocument();
});

it('sem a permissão do painel, o alerta não aparece nem consulta', async () => {
    mockAllowed = ['dashboard_central', 'dashboard_materials'];
    await open();
    expect(await screen.findByText('Operação em dia')).toBeInTheDocument();
    for (const [name, fn] of Object.entries(mockData)) expect([name, fn.mock.calls.length]).toEqual([name, name === 'getCentralMaterialsBelowMin' ? 1 : 0]);
});

it('sem a permissão da Central, nada é consultado', async () => {
    mockAllowed = ALL.slice(1);
    await open();
    expect(screen.getByText('Seu perfil não tem permissão para ver a Central.')).toBeInTheDocument();
    Object.values(mockData).forEach(fn => expect(fn).not.toHaveBeenCalled());
});

it('hoje: andamento, dia sem programação e visita mais longa', async () => {
    await open();
    expect(await screen.findByText('Hoje: 1 de 4 OS programadas concluídas')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Visita mais longa/ }));
    expect(on.onOpenVisit).toHaveBeenCalledWith('88');
});

it('no celular os itens só abrem ao tocar, numa folha', async () => {
    mockWide = false;
    mockData.getCentralSchedule.mockResolvedValue({ total: 0, done: 0, running: 0, suspended: 0, pending: 0 });
    await open();
    expect(await screen.findByText('Nenhuma programação para hoje.')).toBeInTheDocument();
    expect(screen.queryByText('Bomba 02')).not.toBeInTheDocument();
    fireEvent.click(await alert(/^Ativos indisponíveis/));
    const sheet = screen.getByRole('dialog', { name: 'Ativos indisponíveis' });
    expect(within(sheet).getByText('Bomba 02')).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(screen.queryByText('Bomba 02')).not.toBeInTheDocument());
});
