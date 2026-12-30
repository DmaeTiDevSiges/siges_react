import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockData = { getOrderBudgetsOverview: jest.fn(), getContractsForVisitsDashboard: jest.fn() };
let mockAllowed = true;
let mockCanDecide = true;
let mockV2 = false;
jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: mockV2, hideValues: false }) }));
jest.mock('../../services/dataService', () => ({ dataService: mockData }));
jest.mock('../../services/core/supabase', () => ({ supabase: {} }));
jest.mock('../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({ canView: (route: string) => (route === 'orders_budgets_approve_disapprove' ? mockCanDecide : mockAllowed), loading: false }),
}));
jest.mock('../../utils/formatters', () => ({
    ...jest.requireActual('../../utils/formatters'),
    getBrazilDateInputValue: () => '2026-12-22',
}));

import type { OrderBudgetOverview, User } from '../../types';
import { OrderBudgetsDashboard } from './OrderBudgetsDashboard';

const values = (services: number) => ({ services, materials: 0, vehicles: 0 });
const item = (extra: Partial<OrderBudgetOverview>): OrderBudgetOverview => ({
    id: '1', orderId: '9', companyId: '3', companyDescription: 'Empresa X', description: 'Bomba', number: '', budgetDate: '2026-12-01',
    expiresAt: null, notes: '', status: 'waiting', initial: values(1000), final: null, finalSource: null, decisionComments: '',
    documents: [], orderMask: '2026-9', orderTypeCode: 'C', orderTypeSubCode: 'EL', orderObjectCode: 'M', orderPriorityCode: '3', contractId: '7', contractDescription: 'Contrato A', ...extra,
});
const onOpenOrder = jest.fn();
const open = (user: Partial<User> = { id: '1' }) => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <OrderBudgetsDashboard currentUser={user as User} onOpenOrder={onOpenOrder} />
    </QueryClientProvider>,
);
const text = (el: HTMLElement) => el.textContent!.replace(/\s/g, ' ');

beforeEach(() => {
    jest.clearAllMocks();
    mockAllowed = true;
    mockCanDecide = true;
    mockV2 = false;
    mockData.getContractsForVisitsDashboard.mockResolvedValue([{ id: '7', description: 'Contrato A', providerCompanyName: 'Empresa X' }]);
    mockData.getOrderBudgetsOverview.mockResolvedValue([
        item({ id: '1', description: 'Mais novo', submittedAt: '2026-12-20T08:00:00' }),
        item({ id: '2', description: 'Mais antigo', orderId: '12', submittedAt: '2026-12-12T08:00:00', initial: values(2000) }),
        item({ id: '3', description: 'Aprovado', status: 'approved', initial: values(10000), final: values(8500), decidedAt: '2026-12-15T08:00:00' }),
        item({ id: '4', description: 'Rejeitado', status: 'rejected', decidedAt: '2026-12-16T08:00:00', companyId: '5', companyDescription: 'Empresa Y' }),
        item({ id: '5', description: 'Desistido', status: 'cancelled', final: values(900), decidedAt: '2026-12-16T08:00:00', cancelledAt: '2026-12-18T08:00:00' }),
    ]);
});

it('sem permissão não consulta', () => {
    mockAllowed = false;
    open();
    expect(screen.getByText('Seu perfil não tem permissão para ver a aba Orçamentos.')).toBeInTheDocument();
    expect(mockData.getOrderBudgetsOverview).not.toHaveBeenCalled();
});

const region = (name: string) => screen.getByRole('region', { name });
const filter = (name: RegExp) => within(screen.getByRole('group', { name: 'Situação' })).getByRole('button', { name });

it('abre nos em análise, do mais antigo ao mais novo, com os indicadores', async () => {
    open();
    const [first, second] = await screen.findAllByRole('listitem');
    expect(text(first)).toContain('Mais antigo');
    expect(text(first)).toContain('10 dias em análise');
    expect(text(second)).toContain('Mais novo');
    expect(filter(/^Em análise 2$/)).toHaveAttribute('aria-pressed', 'true');
    expect(text(region('Aguardando decisão'))).toContain('R$ 3.000,00');
    expect(text(region('Aguardando decisão'))).toContain('Mais antigo há 10 dias');
    expect(text(region('Aprovado no período'))).toContain('R$ 8.500,00');
    expect(text(region('Aprovado no período'))).toContain('1 cancelado');
    expect(text(region('Aprovado no período'))).not.toContain('rejeitado');
    expect(text(region('Economia no período'))).toContain('R$ 1.500,00 (15,0%)');
    expect(text(region('Economia no período'))).toContain('0 mais caros');
    expect(text(region('Tempo em análise'))).toBe('Tempo em análiseAté 3 dias14 a 7 dias0Mais de 7 dias1');
});

it('a situação filtra a lista; Todos mostra tudo, com o status em cada linha', async () => {
    open();
    await screen.findAllByRole('listitem');
    fireEvent.click(filter(/^Aprovados/));
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(text(screen.getByRole('listitem'))).toContain('(-15,0%) -R$ 1.500,00');
    fireEvent.click(filter(/^Todos/));
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    expect(within(region('Orçamentos')).getAllByText('Em análise')).toHaveLength(2);
});

it('rejeitados e cancelados têm filtros separados', async () => {
    open();
    await screen.findAllByRole('listitem');
    fireEvent.click(filter(/^Rejeitados 1$/));
    expect(text(screen.getByRole('listitem'))).toContain('Empresa Y');
    fireEvent.click(filter(/^Cancelados 1$/));
    expect(text(screen.getByRole('listitem'))).toContain('Cancelado em 18/12/2026');
});

it('sem orçamentos: uma mensagem por bloco', async () => {
    mockData.getOrderBudgetsOverview.mockResolvedValue([]);
    open();
    expect(await screen.findByText('Nenhum orçamento aguardando decisão.')).toBeInTheDocument();
    expect(screen.getByText('Nenhum orçamento em análise.')).toBeInTheDocument();
    expect(screen.getByText('Nenhum orçamento aprovado no período.')).toBeInTheDocument();
});

it('período padrão é o ano; o calendário abre no período atual', async () => {
    open();
    await screen.findAllByRole('listitem');
    expect(text(screen.getByRole('button', { name: 'Período das decisões' }))).toContain('01/01/2026 - 22/12/2026');
    fireEvent.click(screen.getByRole('button', { name: 'Período das decisões' }));
    expect(screen.getByText('Aplicar Período')).toBeInTheDocument();
});

it('estilo Novo: período em pílula, como no painel de Visitas', async () => {
    mockV2 = true;
    open();
    await screen.findAllByRole('listitem');
    fireEvent.click(screen.getByRole('button', { name: 'Período das decisões: 01/01 a 22/12' }));
    expect(screen.getByText('Aplicar Período')).toBeInTheDocument();
});

it('selo da OS abre a OS', async () => {
    open();
    const [first] = await screen.findAllByRole('listitem');
    const seal = within(first).getByRole('button', { name: 'Abrir OS 2026-9' });
    expect(text(seal)).toContain('OS C/EL/M');
    fireEvent.click(seal);
    expect(onOpenOrder).toHaveBeenCalledWith('12');
});

it('mostra a economia por empresa e troca para contrato', async () => {
    open();
    await screen.findAllByRole('listitem');
    const panel = region('Economia no período por grupo');
    expect(text(panel)).toContain('Empresa X1R$ 1.500,00');
    fireEvent.click(within(panel).getByRole('combobox', { name: 'Agrupar economia por' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Contrato' }));
    expect(text(panel)).toContain('Contrato A1R$ 1.500,00');
});

it('lista de contratos vem dos contratos em que o usuário é manager ou viewer; "Todos" fica nesses contratos', async () => {
    mockData.getOrderBudgetsOverview.mockResolvedValue([
        item({ id: '1', description: 'Do meu contrato', submittedAt: '2026-12-20T08:00:00' }),
        item({ id: '2', description: 'De outro contrato', contractId: '99', submittedAt: '2026-12-20T08:00:00' }),
    ]);
    open({ id: '1', isAdminSuper: false });
    expect(text(await screen.findByRole('listitem'))).toContain('Do meu contrato');
    expect(screen.queryByText('De outro contrato')).toBeNull();
    expect(mockData.getContractsForVisitsDashboard).toHaveBeenCalledWith('1', false);
});

it('super admin vê os orçamentos de todos os contratos', async () => {
    mockData.getOrderBudgetsOverview.mockResolvedValue([
        item({ id: '1', description: 'Do meu contrato', submittedAt: '2026-12-20T08:00:00' }),
        item({ id: '2', description: 'De outro contrato', contractId: '99', submittedAt: '2026-12-20T08:00:00' }),
    ]);
    open({ id: '1', isAdminSuper: true });
    expect(await screen.findAllByRole('listitem')).toHaveLength(2);
    expect(mockData.getContractsForVisitsDashboard).toHaveBeenCalledWith('1', true);
});

it('em análise tem Rejeitar e Aprovar para quem pode decidir; Aprovar abre a decisão', async () => {
    open();
    const [first] = await screen.findAllByRole('listitem');
    expect(within(first).getByRole('button', { name: 'Rejeitar' })).toBeInTheDocument();
    fireEvent.click(within(first).getByRole('button', { name: 'Aprovar' }));
    expect(await screen.findByText('O que está sendo aprovado? *')).toBeInTheDocument();
});

it('sem a permissão de aprovar/rejeitar não há botões; decidido também não', async () => {
    mockCanDecide = false;
    open();
    await screen.findAllByRole('listitem');
    expect(screen.queryByRole('button', { name: 'Aprovar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rejeitar' })).toBeNull();
});

it('aprovado não mostra os botões de decisão', async () => {
    open();
    await screen.findAllByRole('listitem');
    fireEvent.click(filter(/^Aprovados/));
    expect(within(screen.getByRole('listitem')).queryByRole('button', { name: 'Aprovar' })).toBeNull();
});
