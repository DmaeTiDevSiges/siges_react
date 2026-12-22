import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockData = { getOrderBudgetsOverview: jest.fn() };
let mockAllowed = true;
jest.mock('../../services/dataService', () => ({ dataService: mockData }));
jest.mock('../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({ canView: () => mockAllowed, loading: false }),
}));
jest.mock('../../utils/formatters', () => ({
    ...jest.requireActual('../../utils/formatters'),
    getBrazilDateInputValue: () => '2026-12-22',
}));

import type { OrderBudgetOverview } from '../../types';
import { OrderBudgetsDashboard } from './OrderBudgetsDashboard';

const values = (services: number) => ({ services, materials: 0, vehicles: 0 });
const item = (extra: Partial<OrderBudgetOverview>): OrderBudgetOverview => ({
    id: '1', orderId: '9', companyId: '3', companyDescription: 'Empresa X', description: 'Bomba', number: '', budgetDate: '2026-12-01',
    expiresAt: null, notes: '', status: 'waiting', initial: values(1000), final: null, finalSource: null, decisionComments: '',
    documents: [], orderMask: '2026-9', contractId: '7', contractDescription: 'Contrato A', ...extra,
});
const onOpenOrder = jest.fn();
const open = () => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <OrderBudgetsDashboard onOpenOrder={onOpenOrder} />
    </QueryClientProvider>,
);
const text = (el: HTMLElement) => el.textContent!.replace(/\s/g, ' ');

beforeEach(() => {
    jest.clearAllMocks();
    mockAllowed = true;
    mockData.getOrderBudgetsOverview.mockResolvedValue([
        item({ id: '1', description: 'Mais novo', submittedAt: '2026-12-20T08:00:00' }),
        item({ id: '2', description: 'Mais antigo', orderId: '12', submittedAt: '2026-12-12T08:00:00', initial: values(2000) }),
        item({ id: '3', description: 'Aprovado', status: 'approved', initial: values(10000), final: values(8500), decidedAt: '2026-12-15T08:00:00' }),
        item({ id: '4', description: 'Rejeitado', status: 'rejected', decidedAt: '2026-12-16T08:00:00', companyId: '5', companyDescription: 'Empresa Y' }),
    ]);
});

it('sem permissão não consulta', () => {
    mockAllowed = false;
    open();
    expect(screen.getByText('Seu perfil não tem permissão para ver a aba Orçamentos.')).toBeInTheDocument();
    expect(mockData.getOrderBudgetsOverview).not.toHaveBeenCalled();
});

it('abre nos em análise, do mais antigo ao mais novo, com os cards de resumo', async () => {
    open();
    const [first, second] = await screen.findAllByRole('listitem');
    expect(text(first)).toContain('Mais antigo');
    expect(text(first)).toContain('10 dias em análise');
    expect(text(second)).toContain('Mais novo');
    expect(text(screen.getByRole('button', { name: /^Em análise/ }))).toContain('R$ 3.000,00 · mais antigo há 10 dias');
    expect(text(screen.getAllByText('Economia')[0].parentElement!)).toContain('R$ 1.500,00 (15,0%)');
});

it('card filtra a lista; tocar de novo mostra todos', async () => {
    open();
    await screen.findAllByRole('listitem');
    fireEvent.click(screen.getByRole('button', { name: /^Aprovados/ }));
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(text(screen.getByRole('listitem'))).toContain('(-15,0%) -R$ 1.500,00');
    fireEvent.click(screen.getByRole('button', { name: /^Aprovados/ }));
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
});

it('tocar no orçamento abre a OS', async () => {
    open();
    const [first] = await screen.findAllByRole('listitem');
    fireEvent.click(within(first).getByRole('button'));
    expect(onOpenOrder).toHaveBeenCalledWith('12');
});

it('mostra a economia por prestadora e por contrato', async () => {
    open();
    await screen.findAllByRole('listitem');
    expect(text(screen.getByText('Economia por prestadora').parentElement!)).toContain('Empresa X1R$ 1.500,00');
    expect(text(screen.getByText('Economia por contrato').parentElement!)).toContain('Contrato A1R$ 1.500,00');
});
