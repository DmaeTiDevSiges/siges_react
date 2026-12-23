import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockData = { getAssetsManagement: jest.fn(), getAssetsManagementOrders: jest.fn(), getContractsForVisitsDashboard: jest.fn() };
let mockAllowed = true;
jest.mock('../../services/dataService', () => ({ dataService: mockData }));
jest.mock('../../services/core/supabase', () => ({ supabase: {} }));
jest.mock('../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({ canView: (route: string) => route === 'dashboard_assets' && mockAllowed, loading: false }),
}));
jest.mock('../../utils/formatters', () => ({
    ...jest.requireActual('../../utils/formatters'),
    getBrazilDateInputValue: () => '2026-12-23',
}));

import type { AssetCost, AssetFailure, AssetsManagementData } from '../../types/assetsManagement';
import type { User } from '../../types';
import { AssetsManagementScreen } from './AssetsManagementScreen';

const failure = (assetId: string, date: string, extra: Partial<AssetFailure> = {}): AssetFailure => ({
    assetId, assetName: `Bomba ${assetId}`, unitName: 'EBAP 01', typeName: 'BOMBA', brand: 'KSB', orderId: `${assetId}${date}`, orderMask: `OS-${date}`,
    startedAt: `${date}T08:00:00`, endedAt: `${date}T17:00:00`, cause: 'CORRETIVA', kind: 'corrective', providerId: '5', providerName: 'Prestadora X', cost: 1000, ...extra,
});
const cost = (assetId: string, value: number, extra: Partial<AssetCost> = {}): AssetCost => ({
    assetId, assetName: `Bomba ${assetId}`, unitId: '1', unitName: 'EBAP 01', typeName: 'BOMBA', brand: 'KSB', isEquipment: true, cost: value, ...extra,
});
const data = (extra: Partial<AssetsManagementData> = {}): AssetsManagementData => ({
    failures: [failure('03', '2026-10-20'), failure('03', '2026-12-03'), failure('03', '2026-12-19'), failure('07', '2026-03-01', { cause: 'VANDALISMO', kind: 'other' }), failure('09', '2025-08-01', { cost: 0 })],
    costs: [cost('03', 4000), cost('07', 1500, { brand: 'WEG', unitId: '2', unitName: 'EBAP 02' }), cost('99', 2500, { assetName: 'Diversos', isEquipment: false })],
    alerts: [{ id: '1', assetId: '20', assetName: 'Gerador 20', unitName: 'ETA', description: 'Vazamento', createdAt: '2026-11-08T08:00:00' }],
    previousCost: 4000, ordersWithoutCause: 14, ...extra,
});
const empty: AssetsManagementData = { failures: [], costs: [], alerts: [], previousCost: 0, ordersWithoutCause: 0 };

const onOpenOrder = jest.fn();
const onOpenAsset = jest.fn();
const ui = (userId = '1') => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AssetsManagementScreen currentUser={{ id: userId } as User} onOpenOrder={onOpenOrder} onOpenAsset={onOpenAsset} />
    </QueryClientProvider>
);
const open = (userId?: string) => render(ui(userId));
const text = (el: HTMLElement) => el.textContent!.replace(/\s/g, ' ');
const goTo = async (tab: string) => { open(); await screen.findByText('Precisa de atenção'); fireEvent.click(screen.getByRole('button', { name: tab })); };
const list = (name: string) => within(screen.getByRole('list', { name }));

beforeEach(() => {
    jest.clearAllMocks();
    mockAllowed = true;
    mockData.getContractsForVisitsDashboard.mockResolvedValue([{ id: '7', description: 'Contrato A', providerCompanyName: 'Prestadora X' }]);
    mockData.getAssetsManagement.mockResolvedValue(data());
    mockData.getAssetsManagementOrders.mockResolvedValue({ total: 0, items: [] });
});

// Aqui abrir a OS não desmonta a tela; uma entrada nova descarta o que ficou guardado.
afterEach(() => { mockAllowed = true; open('descarta').unmount(); });

describe('acesso e consulta', () => {
    it('sem permissão não consulta', () => {
        mockAllowed = false;
        open();
        expect(screen.getByText('Seu perfil não tem permissão para ver a Gestão de Ativos.')).toBeInTheDocument();
        expect(mockData.getAssetsManagement).not.toHaveBeenCalled();
    });

    it('abre na Visão geral com os últimos 12 meses', async () => {
        open();
        await screen.findByText('Precisa de atenção');
        expect(mockData.getAssetsManagement).toHaveBeenCalledTimes(1);
        expect(mockData.getAssetsManagement).toHaveBeenCalledWith({ start: '2025-12-24', end: '2026-12-23' }, []);
    });

    it('erro mostra mensagem e permite tentar de novo', async () => {
        mockData.getAssetsManagement.mockRejectedValueOnce(new Error('offline'));
        open();
        await screen.findByText('Não foi possível carregar a Gestão de Ativos.');
        fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
        expect(await screen.findByText('Precisa de atenção')).toBeInTheDocument();
    });

    it('escolher um contrato consulta de novo com ele', async () => {
        open();
        await screen.findByText('Precisa de atenção');
        fireEvent.click(screen.getByText('CONTRATO'));
        fireEvent.click(await screen.findByText('Contrato A'));
        fireEvent.click(screen.getByRole('button', { name: /aplicar|confirmar/i }));
        await waitFor(() => expect(mockData.getAssetsManagement).toHaveBeenLastCalledWith({ start: '2025-12-24', end: '2026-12-23' }, ['7']));
    });
});

describe('Visão geral', () => {
    it('cards com valor e variação sobre o período anterior', async () => {
        open();
        const cards = await screen.findByRole('group', { name: 'Resumo' });
        expect(text(cards)).toContain('Falhas4+300% sobre o período anterior');
        expect(text(cards)).toContain('Ativos com retorno1sem comparação');
        expect(text(cards)).toContain('R$ 8.000,00+100% sobre o período anterior');
        expect(text(cards)).toContain('Alertas abertos1situação de hoje');
    });

    it('lista o que precisa de atenção; só com alerta abre a ficha direto', async () => {
        open();
        await screen.findByText('Precisa de atenção');
        const [first, second] = list('Precisa de atenção').getAllByRole('button');
        expect(text(first)).toContain('Bomba 03');
        expect(text(first)).toContain('3 falhas em 90 dias, última há 4 dias');
        expect(text(second)).toContain('alerta aberto há 45 dias');
        fireEvent.click(second);
        expect(onOpenAsset).toHaveBeenCalledWith('20');
        fireEvent.click(first);
        expect(screen.getByRole('dialog', { name: 'Bomba 03' })).toBeInTheDocument();
    });

    it('Alertas abertos lista todos, inclusive os recentes, e abre a ficha', async () => {
        mockData.getAssetsManagement.mockResolvedValue(data({ alerts: [{ id: '2', assetId: '21', assetName: 'Gerador 21', unitName: 'ETA', description: 'Ruído', createdAt: '2026-12-20T08:00:00' }] }));
        open();
        const cards = await screen.findByRole('group', { name: 'Resumo' });
        fireEvent.click(within(cards).getByRole('button', { name: /^Alertas abertos/ }));
        const item = await screen.findByRole('button', { name: /Gerador 21/ });
        expect(text(item)).toContain('Ruído');
        expect(text(item)).toContain('20/12/2026');
        fireEvent.click(item);
        expect(onOpenAsset).toHaveBeenCalledWith('21');
    });

    it('sem nada a mostrar', async () => {
        mockData.getAssetsManagement.mockResolvedValue(empty);
        open();
        expect(await screen.findByText('Nenhum equipamento precisa de atenção no momento.')).toBeInTheDocument();
    });

    it('cards levam às abas', async () => {
        open();
        const cards = await screen.findByRole('group', { name: 'Resumo' });
        fireEvent.click(within(cards).getByRole('button', { name: /^Custo total/ }));
        expect(screen.getByText('Onde o dinheiro foi gasto')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Visão geral' }));
        fireEvent.click(within(screen.getByRole('group', { name: 'Resumo' })).getByRole('button', { name: /^Falhas/ }));
        expect(screen.getByText('Equipamentos que mais voltam a falhar')).toBeInTheDocument();
    });
});

describe('Falhas', () => {
    it('trocar o prazo muda os retornos sem consultar de novo', async () => {
        await goTo('Falhas');
        const row = () => text(list('Equipamentos que mais voltam a falhar').getAllByRole('listitem')[0]);
        expect(row()).toContain('Retornos1');
        fireEvent.click(screen.getByRole('button', { name: '60 dias' }));
        expect(row()).toContain('Retornos2');
        expect(row()).toContain('30 dias');
        expect(mockData.getAssetsManagement).toHaveBeenCalledTimes(1);
    });

    it('prestadora com menos de 5 reparos não mostra percentual', async () => {
        await goTo('Falhas');
        expect(text(list('Reparos por prestadora').getByRole('listitem'))).toContain('poucos reparos');
    });

    it('prestadora com 5 reparos mostra o percentual', async () => {
        mockData.getAssetsManagement.mockResolvedValue(data({ failures: ['1', '2', '3', '4', '5'].map(id => failure(id, '2026-03-01')) }));
        await goTo('Falhas');
        expect(text(list('Reparos por prestadora').getByRole('listitem'))).toContain('0%');
    });

    it('OS sem causa abre a lista delas', async () => {
        await goTo('Falhas');
        fireEvent.click(screen.getByRole('button', { name: '14 OS sem causa no período não entram na conta.' }));
        await waitFor(() => expect(mockData.getAssetsManagementOrders).toHaveBeenCalledWith({ start: '2025-12-24', end: '2026-12-23' }, [], 'no_cause', null));
    });

    it('prestadora e causa abrem as OS que formaram o número', async () => {
        await goTo('Falhas');
        fireEvent.click(list('Reparos por prestadora').getByRole('button', { name: /Prestadora X/ }));
        expect(text(await screen.findByRole('button', { name: /OS-2026-10-20/ }))).toContain('Não voltou no prazo');
        fireEvent.click(screen.getByRole('button', { name: /OS-2026-10-20/ }));
        expect(onOpenOrder).toHaveBeenCalledWith('032026-10-20');
        fireEvent.click(list('Causas das falhas').getByRole('button', { name: /VANDALISMO/ }));
        expect(await screen.findByRole('button', { name: /OS-2026-03-01/ })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /OS-2026-10-20/ })).toBeNull();
        expect(mockData.getAssetsManagementOrders).not.toHaveBeenCalled();
    });

    it('sem falhas no período', async () => {
        mockData.getAssetsManagement.mockResolvedValue(empty);
        await goTo('Falhas');
        expect(screen.getByText('Nenhuma falha no período.')).toBeInTheDocument();
    });
});

describe('painel do ativo', () => {
    it('mostra as falhas e abre a OS ou a ficha', async () => {
        await goTo('Falhas');
        fireEvent.click(screen.getByRole('button', { name: 'Bomba 03' }));
        const panel = screen.getByRole('dialog', { name: 'Bomba 03' });
        expect(text(panel)).toContain('3 falhas no período, R$ 3.000,00');
        const [latest] = within(panel).getAllByRole('listitem');
        for (const part of ['19/12/2026', 'OS-2026-12-19', 'R$ 1.000,00', 'CORRETIVA', 'Prestadora X', 'Retorno: 16 dias depois da falha anterior']) expect(text(latest)).toContain(part);
        fireEvent.click(within(latest).getByRole('button', { name: 'Abrir OS OS-2026-12-19' }));
        expect(onOpenOrder).toHaveBeenCalledWith('032026-12-19');
        fireEvent.click(within(panel).getByRole('button', { name: 'Abrir ficha do ativo' }));
        expect(onOpenAsset).toHaveBeenCalledWith('03');
    });

    it('Esc fecha', async () => {
        await goTo('Falhas');
        fireEvent.click(screen.getByRole('button', { name: 'Bomba 03' }));
        fireEvent.keyDown(document, { key: 'Escape' });
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });
});

describe('Custos', () => {
    it('fecha o total com o que não é equipamento e troca o agrupamento', async () => {
        await goTo('Custos');
        const page = text(document.body);
        expect(page).toContain('R$ 8.000,00');
        expect(page).toContain('R$ 5.500,00');
        expect(text(screen.getByRole('button', { name: /^Não é equipamento \(Diversos e Edificação\)/ }))).toContain('R$ 2.500,00');
        const names = () => list('Onde o dinheiro foi gasto').getAllByRole('listitem').map(el => text(el));
        expect(names()[0]).toContain('Bomba 03');
        fireEvent.click(screen.getByRole('button', { name: 'Marca' }));
        expect(names().join()).toMatch(/KSB.*WEG/);
        fireEvent.click(screen.getByRole('button', { name: 'Unidade' }));
        expect(names().join()).toMatch(/EBAP 01.*EBAP 02/);
    });

    it('Em equipamentos e Só com falhas abrem as OS delas', async () => {
        await goTo('Custos');
        fireEvent.click(screen.getByRole('button', { name: /^Em equipamentos/ }));
        await waitFor(() => expect(mockData.getAssetsManagementOrders).toHaveBeenCalledWith({ start: '2025-12-24', end: '2026-12-23' }, [], 'equipment', null));
        const failures = screen.getByRole('button', { name: /^Só com falhas/ });
        expect(text(failures)).toContain('R$ 4.000,00');
        fireEvent.click(failures);
        expect(await screen.findByRole('button', { name: /OS-2026-12-19/ })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /OS-2025-08-01/ })).toBeNull();
    });

    it('tocar em um total abre as OS dele, avisando quando há mais de 200', async () => {
        mockData.getAssetsManagementOrders.mockResolvedValue({
            total: 350,
            items: Array.from({ length: 200 }, (_, i) => ({ orderId: String(i), orderMask: `M${i}`, startedAt: '2026-12-01T08:00:00', assetName: 'Bomba 03', unitName: 'EBAP 01', cause: '', cost: 10 })),
        });
        await goTo('Custos');
        fireEvent.click(screen.getByRole('button', { name: 'Marca' }));
        fireEvent.click(screen.getByRole('button', { name: /^WEG/ }));
        expect(await screen.findByText('Mostrando as 200 mais recentes de 350.')).toBeInTheDocument();
        expect(mockData.getAssetsManagementOrders).toHaveBeenCalledWith({ start: '2025-12-24', end: '2026-12-23' }, [], 'brand', 'WEG');
        fireEvent.click(screen.getByRole('button', { name: /M0/ }));
        expect(onOpenOrder).toHaveBeenCalledWith('0');
    });
});

describe('voltar da OS ou da ficha', () => {
    const openPanelAndOrder = async () => {
        const view = open();
        await screen.findByText('Precisa de atenção');
        fireEvent.click(screen.getByText('CONTRATO'));
        fireEvent.click(await screen.findByText('Contrato A'));
        fireEvent.click(screen.getByRole('button', { name: /aplicar|confirmar/i }));
        await screen.findByText('Precisa de atenção');
        fireEvent.click(screen.getByRole('button', { name: 'Falhas' }));
        fireEvent.click(await screen.findByRole('button', { name: '60 dias' }));
        fireEvent.click(screen.getByRole('button', { name: 'Bomba 03' }));
        fireEvent.click(screen.getByRole('button', { name: 'Abrir OS OS-2026-12-19' }));
        view.unmount();
    };

    it('reabre com a mesma aba, contrato, prazo e painel', async () => {
        await openPanelAndOrder();
        open();
        expect(await screen.findByRole('dialog', { name: 'Bomba 03' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: '60 dias', hidden: true })).toHaveAttribute('aria-pressed', 'true');
        expect(mockData.getAssetsManagement).toHaveBeenLastCalledWith({ start: '2025-12-24', end: '2026-12-23' }, ['7']);
    });

    it('vale uma vez só: entrar de novo pelo menu começa do início', async () => {
        await openPanelAndOrder();
        open().unmount();
        open();
        expect(await screen.findByText('Precisa de atenção')).toBeInTheDocument();
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('não passa para outro usuário', async () => {
        await openPanelAndOrder();
        open('2');
        expect(await screen.findByText('Precisa de atenção')).toBeInTheDocument();
        expect(mockData.getAssetsManagement).toHaveBeenLastCalledWith({ start: '2025-12-24', end: '2026-12-23' }, []);
    });
});
