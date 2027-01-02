import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const ALL = ['dashboard_central', 'dashboard_orders', 'dashboard_orders_visits', 'dashboard_units_assets_tags', 'dashboard_materials', 'dashboard_orders_budgets', 'orders_daily_schedule'];
let mockAllowed: string[] = ALL;
let mockWide = true;
const mockData = {
    getCentralOverdueOrders: jest.fn(), getCentralMaintenanceAssets: jest.fn(), getCentralVisitsToApprove: jest.fn(), getCentralMaterialsBelowMin: jest.fn(), getCentralMaterialMovements: jest.fn(),
    getCentralBudgetsWaiting: jest.fn(), getCentralSchedule: jest.fn(), getCentralVisitsInProgress: jest.fn(),
    getCentralOrdersMonth: jest.fn(), getCentralAvailabilityMonth: jest.fn(), getCentralVisitsMonth: jest.fn(), getCentralRequestsWaiting: jest.fn(),
    getCentralAuthorizedOrders: jest.fn(), getCentralTransportExpenses: jest.fn(), getCentralContractsExpiring: jest.fn(),
    getCentralEvaluationsPending: jest.fn(), getCentralIdleness: jest.fn(), getCentralTeamsTotal: jest.fn(),
};
jest.mock('../../services/dataService', () => ({ dataService: mockData }));
jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: true, hideValues: false }) }));
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: (k: string) => mockAllowed.includes(k), loading: false }) }));
jest.mock('../../hooks/useMediaQuery', () => ({ useMediaQuery: () => mockWide }));

import type { User } from '../../types';
import { ManagementCentralScreen } from './ManagementCentralScreen';

const on = { onOpenOrder: jest.fn(), onOpenVisit: jest.fn(), onOpenAsset: jest.fn(), onOpenPanel: jest.fn() };
const open = async (isAdminSuper = true) => {
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <ManagementCentralScreen currentUser={{ id: '1', isAdminSuper } as User} {...on} />
        </QueryClientProvider>,
    );
    await act(async () => { await Promise.resolve(); });
};
const alert = (name: RegExp) => screen.findByRole('button', { name });

beforeEach(() => {
    jest.clearAllMocks();
    sessionStorage.clear();
    mockAllowed = ALL;
    mockWide = true;
    mockData.getCentralOverdueOrders.mockResolvedValue({
        total: 25, highPriority: 1, withoutDate: 2,
        items: Array.from({ length: 25 }, (_, i) => ({ id: String(i + 1), mask: `OS-${i + 1}`, unit: 'Estação', services: 'Revisão', priorityCode: 'AT', days: 60 - i, company: { name: `Empresa ${i + 1}`, logo: 'https://x/b.png' } })),
    });
    mockData.getCentralMaintenanceAssets.mockResolvedValue({ total: 1, items: [{ id: '4', code: '31061', description: 'Bomba 02', place: 'Oficina', unit: 'Elevatória', since: null }] });
    mockData.getCentralVisitsToApprove.mockResolvedValue([{ id: '77', mask: 'V-77', unit: 'Reservatório', leader: 'Ana', company: { name: 'Alfa', logo: 'https://x/a.png' }, stage: 'technical', since: null }]);
    mockData.getCentralMaterialsBelowMin.mockResolvedValue([]);
    mockData.getCentralMaterialMovements.mockResolvedValue([]);
    mockData.getCentralBudgetsWaiting.mockResolvedValue([{ id: '3', orderId: '90', orderMask: 'OS-90', description: 'Motor', total: 100 }]);
    mockData.getCentralSchedule.mockResolvedValue({ total: 4, done: 1, running: 1, suspended: 0, pending: 2 });
    mockData.getCentralVisitsInProgress.mockResolvedValue([{ id: '88', unit: 'Central', teamKey: 't1', startedAt: '2020-01-01T08:00:00' }]);
});
beforeEach(() => {
    mockData.getCentralOrdersMonth.mockResolvedValue({
        open: 41, done: 128, donePrevious: 116, lead: 3.4, leadPrevious: 3.9,
        weeks: [[30, 32], [33, 31], [36, 34], [29, 30], [24, 18], [21, 15]].map(([opened, done], i) => ({ start: `2026-12-0${i + 1}`, opened, done })),
    });
    mockData.getCentralAvailabilityMonth.mockResolvedValue({ current: 94.2, previous: 95.3 });
    mockData.getCentralVisitsMonth.mockResolvedValue({ cost: 86400, costPrevious: 80000, visits: 70 });
    mockData.getCentralRequestsWaiting.mockResolvedValue(9);
    mockData.getCentralAuthorizedOrders.mockResolvedValue(5);
    mockData.getCentralTransportExpenses.mockResolvedValue(18200);
    mockData.getCentralContractsExpiring.mockResolvedValue(1);
    mockData.getCentralEvaluationsPending.mockResolvedValue(3);
    mockData.getCentralIdleness.mockResolvedValue(null);
    mockData.getCentralTeamsTotal.mockResolvedValue(10);
});
const clear = () => {
    mockData.getCentralOverdueOrders.mockResolvedValue({ total: 0, highPriority: 0, withoutDate: 0, items: [] });
    mockData.getCentralMaintenanceAssets.mockResolvedValue({ total: 0, items: [] });
    mockData.getCentralVisitsToApprove.mockResolvedValue([]);
    mockData.getCentralBudgetsWaiting.mockResolvedValue([]);
};

it('soma os alertas, esconde o zerado e abre o primeiro ao lado', async () => {
    await open();
    expect(await screen.findByText('28 itens precisam de você')).toBeInTheDocument();
    expect(screen.queryByText(/no mínimo ou abaixo ·/)).not.toBeInTheDocument();
    expect(screen.getByText('31061 - Bomba 02')).toBeInTheDocument();
    expect(screen.getByText('2 OS abertas não têm data de autorização e não entram nesta conta.')).toBeInTheDocument();
    expect(mockData.getCentralOverdueOrders).toHaveBeenCalledWith(30);
});

it('a lista cresce conforme a rolagem chega ao fim', async () => {
    const original = window.IntersectionObserver;
    let reachEnd: () => void = () => {};
    window.IntersectionObserver = class {
        constructor(callback: any) { reachEnd = () => callback([{ isIntersecting: true }]); }
        observe() {} unobserve() {} disconnect() {}
    } as any;
    try {
        await open();
        fireEvent.click(await alert(/^OS atrasadas/));
        expect(screen.getByText('OS-20')).toBeInTheDocument();
        expect(screen.queryByText('OS-21')).not.toBeInTheDocument();
        act(() => reachEnd());
        expect(screen.getByText('OS-25')).toBeInTheDocument();
    } finally {
        window.IntersectionObserver = original;
    }
});

it('tocar na empresa filtra a lista, vale ao voltar e some ao tocar de novo ou trocar de cartão', async () => {
    const visit = (id: string, unit: string, name: string) => ({ id, mask: `V-${id}`, unit, leader: 'Ana', company: { name }, stage: 'technical', since: null });
    mockData.getCentralVisitsToApprove.mockResolvedValue([visit('1', 'Norte', 'Alfa'), visit('2', 'Sul', 'Beta'), visit('3', 'Leste', 'Beta')]);
    await open();
    fireEvent.click(await alert(/^Visitas aguardando/));
    fireEvent.click(screen.getByRole('button', { name: 'Beta: 2' }));
    expect(screen.queryByText('Norte')).not.toBeInTheDocument();
    expect(screen.getByText('Sul')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Alfa: 1' })).toBeInTheDocument();
    cleanup();
    await open();
    expect(await screen.findByRole('button', { name: 'Beta: 2' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText('Norte')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Beta: 2' }));
    expect(screen.getByText('Norte')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Alfa: 1' }));
    fireEvent.click(await alert(/^OS atrasadas/));
    fireEvent.click(await alert(/^Visitas aguardando/));
    expect(screen.getByText('Sul')).toBeInTheDocument();
});

it('ao voltar para a tela, o cartão escolhido continua aberto', async () => {
    await open();
    fireEvent.click(await alert(/^Visitas aguardando/));
    cleanup();
    await open();
    expect(await alert(/^Visitas aguardando/)).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Reservatório')).toBeInTheDocument();
});

it('materiais: o cartão soma estoque baixo e compras; ao abrir, quatro cartões trocam a lista', async () => {
    const move = (id: string, stage: string) => ({ id, stage, description: `Compra ${id}`, unit: 'UN', quantity: 2, total: 100, detail: 'Ana', date: '2026-12-20T08:00:00' });
    mockData.getCentralMaterialsBelowMin.mockResolvedValue([{ id: '9', description: 'Rolamento', unit: 'UN', warehouse: 'Central', quantity: 0, minStock: 2, unitCost: 40 }]);
    mockData.getCentralMaterialMovements.mockResolvedValue([move('p1', 'pending'), move('p2', 'pending'), move('a1', 'authorized'), move('e1', 'entry')]);
    await open();
    fireEvent.click(await alert(/^Materiais\s*1 no mínimo ou abaixo · 2 compras pendentes · 1 autorizada\s*4$/));
    const parts = within(screen.getByRole('group', { name: 'Partes de Materiais' }));
    expect(parts.getAllByRole('button').map(b => b.textContent?.replace(/\s/g, ' '))).toEqual([
        'Materiais no mínimo ou abaixo1R$ 80,00 para repor', 'Compras Pendentes2R$ 200,00', 'Compras Autorizadas1R$ 100,00', 'Entradas nos últimos 60 dias1R$ 100,00',
    ]);
    expect(screen.getByText('Rolamento')).toBeInTheDocument();
    fireEvent.click(parts.getByRole('button', { name: /^Compras Pendentes/ }));
    expect(screen.getByText('Compra p1')).toBeInTheDocument();
    expect(screen.queryByText('Rolamento')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Abrir/ })).not.toBeInTheDocument();
});

it('orçamentos em análise aparecem mesmo zerados', async () => {
    mockData.getCentralBudgetsWaiting.mockResolvedValue([]);
    await open();
    fireEvent.click(await alert(/^Orçamentos em análise\s*Nenhum em análise\s*0$/));
    expect(screen.getByText('Nada pendente aqui.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir Orçamentos' }));
    expect(on.onOpenPanel).toHaveBeenCalledWith('budgets');
    fireEvent.click(screen.getByRole('button', { name: 'Contratos: 0' }));
    expect(screen.getByText('Contratos: nada pendente')).toBeInTheDocument();
});

it('OS, visita, orçamento e painel abrem no lugar certo', async () => {
    await open();
    fireEvent.click(await alert(/^Ativos em manutenção/));
    expect(screen.queryByRole('button', { name: /^Abrir/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^31061 - Bomba 02/ }));
    expect(on.onOpenAsset).toHaveBeenCalledWith('4');
    fireEvent.click(await alert(/^OS atrasadas/));
    expect(screen.queryByText(/^Mostrando/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /OS-1\b/ }));
    expect(on.onOpenOrder).toHaveBeenLastCalledWith('1', undefined);
    expect(screen.getAllByAltText('Empresa 1')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /^Abrir/ })).not.toBeInTheDocument();
    fireEvent.click(await alert(/^Visitas aguardando/));
    expect(screen.getByRole('button', { name: 'Alfa: 1' })).toHaveTextContent('1');
    expect(screen.getAllByAltText('Alfa')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /^Abrir/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Reservatório/ }));
    expect(on.onOpenVisit).toHaveBeenCalledWith('77');
    fireEvent.click(await alert(/^Orçamentos em análise/));
    fireEvent.click(screen.getByRole('button', { name: /^Motor/ }));
    expect(on.onOpenOrder).toHaveBeenLastCalledWith('90', 'Orçamentos');
});

it('mês comparado ao anterior e fila das semanas; falha de um número não derruba os outros', async () => {
    mockData.getCentralVisitsMonth.mockRejectedValue(new Error('sem rede'));
    await open();
    const month = within(screen.getByRole('region', { name: 'Números do mês' }));
    expect(await month.findByText('1,1 ponto a menos')).toBeInTheDocument();
    expect(month.getByText('12 a mais')).toBeInTheDocument();
    expect(month.getByText('0,5 dia mais rápido')).toBeInTheDocument();
    expect(await month.findByRole('button', { name: 'Tentar de novo: Custo das visitas' })).toBeInTheDocument();
    expect(screen.getByText('A fila cresceu 12 OS nas duas últimas semanas')).toBeInTheDocument();
    expect(await screen.findByText('de 10 equipes')).toBeInTheDocument();
});

it('filtro de área cuja consulta falhou não mostra zero', async () => {
    mockData.getCentralMaintenanceAssets.mockRejectedValue(new Error('sem rede'));
    await open();
    expect(await screen.findByRole('button', { name: 'Ativos: não carregou' })).toBeInTheDocument();
});

it('painel que não carregou diz isso, em vez de mostrar zero', async () => {
    mockData.getCentralOrdersMonth.mockRejectedValue(new Error('sem rede'));
    await open();
    const panels = within(screen.getByRole('region', { name: 'Todos os painéis' }));
    expect(await panels.findByRole('button', { name: /^OS's\s*—\s*não carregou/ })).toBeInTheDocument();
});

it('todos os painéis: só os permitidos, cada um com seu número', async () => {
    await open();
    const panels = within(screen.getByRole('region', { name: 'Todos os painéis' }));
    expect(panels.queryByText('Central')).not.toBeInTheDocument();
    expect(panels.queryByText('Transportes')).not.toBeInTheDocument();
    fireEvent.click(await panels.findByRole('button', { name: /41\s*em aberto/ }));
    expect(on.onOpenPanel).toHaveBeenCalledWith('orders');
});

it('filtra por área', async () => {
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'Serviços: 26' }));
    const list = screen.getByRole('region', { name: 'Precisa de você' });
    expect(within(list).queryByText('Ativos em manutenção')).not.toBeInTheDocument();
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
    mockData.getCentralMaintenanceAssets.mockRejectedValueOnce(new Error('sem rede'));
    await open();
    const retry = await screen.findByRole('button', { name: 'Tentar de novo: Ativos em manutenção' });
    expect(screen.getByText('Não foi possível verificar tudo')).toBeInTheDocument();
    expect(screen.queryByText('Operação em dia')).not.toBeInTheDocument();
    fireEvent.click(retry);
    expect(await screen.findByText('Operação em dia')).toBeInTheDocument();
});

it('sem a permissão do painel, o alerta não aparece nem consulta', async () => {
    mockAllowed = ['dashboard_central', 'dashboard_materials'];
    await open();
    expect(await screen.findByText('Operação em dia')).toBeInTheDocument();
    // Contratos é sempre permitido ao admin super.
    for (const [name, fn] of Object.entries(mockData)) expect([name, fn.mock.calls.length]).toEqual([name, ['getCentralMaterialsBelowMin', 'getCentralMaterialMovements', 'getCentralContractsExpiring'].includes(name) ? 1 : 0]);
});

it('quem não é admin super não vê a Central, mesmo com a permissão', async () => {
    await open(false);
    expect(screen.getByText('Seu perfil não tem permissão para ver a Central.')).toBeInTheDocument();
    Object.values(mockData).forEach(fn => expect(fn).not.toHaveBeenCalled());
});

it('sem a permissão da Central, nada é consultado', async () => {
    mockAllowed = ALL.slice(1);
    await open();
    expect(screen.getByText('Seu perfil não tem permissão para ver a Central.')).toBeInTheDocument();
    Object.values(mockData).forEach(fn => expect(fn).not.toHaveBeenCalled());
});

it('hoje: andamento, dia sem programação e visita mais longa', async () => {
    await open();
    expect(await screen.findByText('Hoje: 1 das 4 OS programadas já concluídas')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Visita mais longa/ }));
    expect(on.onOpenVisit).toHaveBeenCalledWith('88');
});

it('no celular os itens só abrem ao tocar, numa folha', async () => {
    mockWide = false;
    mockData.getCentralSchedule.mockResolvedValue({ total: 0, done: 0, running: 0, suspended: 0, pending: 0 });
    await open();
    expect(await screen.findByText('Nenhuma programação para hoje.')).toBeInTheDocument();
    expect(screen.queryByText('31061 - Bomba 02')).not.toBeInTheDocument();
    fireEvent.click(await alert(/^Ativos em manutenção/));
    const sheet = screen.getByRole('dialog', { name: 'Ativos em manutenção' });
    expect(within(sheet).getByText('31061 - Bomba 02')).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(screen.queryByText('31061 - Bomba 02')).not.toBeInTheDocument());
});
