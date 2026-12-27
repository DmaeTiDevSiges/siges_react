import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';

const getContractsManagement = jest.fn();
jest.mock('../../services/dataService', () => ({
    dataService: { getContractsManagement: (...a: unknown[]) => getContractsManagement(...a) },
}));
jest.mock('../../services/offline/offlineSync', () => ({ subscribeOfflineSync: jest.fn() }));

import { ContractsManagement } from './ContractsManagement';
import { createQueryClient } from '../../services/core/queryClient';

const inDays = (days: number) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 19);

const row = (id: string, over: Record<string, unknown> = {}) => ({
    contractId: id,
    code: `CT-${id}`,
    clientName: `Cliente ${id}`,
    managerNames: ['Gestor'],
    logoUrl: null,
    isAvailable: true,
    dateStart: '2026-01-01T00:00:00',
    dateEnd: inDays(400),
    totalValue: 1000,
    executedValue: 400,
    visitsCount: 2,
    monthly: [],
    ...over,
});

const renderScreen = (onSelect = jest.fn()) => {
    render(
        <QueryClientProvider client={createQueryClient()}>
            <ContractsManagement onSelect={onSelect} />
        </QueryClientProvider>,
    );
    return onSelect;
};

beforeEach(() => getContractsManagement.mockReset());

describe('ContractsManagement', () => {
    it('mostra os indicadores do painel', async () => {
        getContractsManagement.mockResolvedValue([row('1'), row('2', { executedValue: 200 })]);
        renderScreen();
        await screen.findByTestId('contract-row-1');
        expect(screen.getByTestId('kpi-active')).toHaveTextContent('2');
        expect(screen.getByTestId('kpi-total')).toHaveTextContent('2.000,00');
        expect(screen.getByTestId('kpi-executed').previousElementSibling).toHaveTextContent('Aprovado');
        expect(screen.queryByText('Executado')).toBeNull();
        expect(screen.getByTestId('kpi-executed')).toHaveTextContent('600,00');
        expect(screen.getByTestId('kpi-balance')).toHaveTextContent('1.400,00');
    });

    it('linha mostra % executado e saldo; sem valor contratado mostra traço', async () => {
        getContractsManagement.mockResolvedValue([row('1'), row('2', { totalValue: null })]);
        renderScreen();
        const r1 = await screen.findByTestId('contract-row-1');
        expect(within(r1).getByText('40%')).toBeInTheDocument();
        expect(within(r1).getByText(/600,00/)).toBeInTheDocument();
        const r2 = screen.getByTestId('contract-row-2');
        expect(within(r2).queryByText(/NaN|Infinity/)).toBeNull();
        expect(within(r2).getAllByText('—').length).toBeGreaterThan(0);
    });

    it('filtro de prazo: chip PRAZO abre a seleção e "Até 30 dias" mantém só o contrato que vence nesse prazo', async () => {
        getContractsManagement.mockResolvedValue([row('1'), row('2', { dateEnd: inDays(10) })]);
        renderScreen();
        await screen.findByTestId('contract-row-1');
        await userEvent.click(screen.getByText('PRAZO:'));
        await userEvent.click(within(await screen.findByRole('dialog')).getByText('Até 30 dias'));
        expect(screen.queryByTestId('contract-row-1')).toBeNull();
        expect(screen.getByTestId('contract-row-2')).toBeInTheDocument();
    });

    it('filtros ficam no cabeçalho, no estilo padrão (chips), sem os botões de pílula antigos', async () => {
        getContractsManagement.mockResolvedValue([row('1')]);
        renderScreen();
        await screen.findByTestId('contract-row-1');
        const filters = screen.getByTestId('contracts-filters');
        expect(within(filters).getByText('SITUAÇÃO:')).toBeInTheDocument();
        expect(within(filters).getByText('PRAZO:')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Qualquer prazo' })).toBeNull();
        expect(screen.queryByRole('button', { name: 'Vencidos' })).toBeNull();
    });

    it('filtro de situação: padrão é Ativos; escolher Todos mostra também os inativos', async () => {
        getContractsManagement.mockResolvedValue([row('1'), row('2', { isAvailable: false })]);
        renderScreen();
        await screen.findByTestId('contract-row-1');
        expect(screen.queryByTestId('contract-row-2')).toBeNull();
        await userEvent.click(screen.getByText('SITUAÇÃO:'));
        await userEvent.click(within(await screen.findByRole('dialog')).getByText('Todos'));
        expect(screen.getByTestId('contract-row-2')).toBeInTheDocument();
    });

    it('contrato sem gestor aparece na faixa de alertas', async () => {
        getContractsManagement.mockResolvedValue([row('1', { managerNames: [] })]);
        renderScreen();
        await screen.findByTestId('contract-row-1');
        expect(screen.getByTestId('alerts-strip')).toHaveTextContent(/1 sem gestor/i);
    });

    it('clicar na linha chama onSelect com o id do contrato', async () => {
        getContractsManagement.mockResolvedValue([row('7')]);
        const onSelect = renderScreen();
        fireEvent.click(await screen.findByTestId('contract-row-7'));
        expect(onSelect).toHaveBeenCalledWith('7');
    });

    it('lista vazia mostra estado vazio', async () => {
        getContractsManagement.mockResolvedValue([]);
        renderScreen();
        expect(await screen.findByText('Nenhum contrato encontrado.')).toBeInTheDocument();
    });

    it('erro na consulta mostra mensagem de erro, não lista vazia nem KPIs zerados', async () => {
        getContractsManagement.mockRejectedValue(new Error('relation "v_contracts_management" does not exist'));
        renderScreen();
        expect(await screen.findByText(/Não foi possível carregar a gestão de contratos/, undefined, { timeout: 5000 })).toBeInTheDocument();
        expect(screen.queryByText('Nenhum contrato encontrado.')).toBeNull();
        expect(screen.queryByTestId('kpi-active')).toBeNull();
    });

    it('card mostra o logo da empresa; sem logo cai nas iniciais', async () => {
        getContractsManagement.mockResolvedValue([
            row('1', { clientName: 'DMAE Agua', logoUrl: 'https://x/logo.png' }),
            row('2', { clientName: 'DMAE Pluvial', logoUrl: null }),
        ]);
        renderScreen();
        const r1 = await screen.findByTestId('contract-row-1');
        expect(within(r1).getByAltText('DMAE Agua')).toBeInTheDocument();
        const r2 = screen.getByTestId('contract-row-2');
        expect(within(r2).queryByRole('img')).toBeNull();
        expect(within(r2).getByText('DP')).toBeInTheDocument();
    });

    it('saldo ignora contratos sem valor e o painel avisa quanto foi executado neles', async () => {
        getContractsManagement.mockResolvedValue([
            row('1', { totalValue: 1000, executedValue: 400 }),
            row('2', { totalValue: null, executedValue: 250 }),
        ]);
        renderScreen();
        await screen.findByTestId('contract-row-1');
        expect(screen.getByTestId('kpi-executed')).toHaveTextContent('650,00');
        expect(screen.getByTestId('kpi-balance')).toHaveTextContent('600,00');
        expect(screen.getByTestId('no-value-note')).toHaveTextContent(/1 contrato sem valor/i);
        expect(screen.getByTestId('no-value-note')).toHaveTextContent('250,00');
        expect(screen.getByTestId('no-value-note')).toHaveTextContent(/aprovados/i);
    });

    it('sem contratos sem valor o aviso não aparece', async () => {
        getContractsManagement.mockResolvedValue([row('1')]);
        renderScreen();
        await screen.findByTestId('contract-row-1');
        expect(screen.queryByTestId('no-value-note')).toBeNull();
    });

    it('card informa o valor executado, inclusive em contrato sem valor contratado', async () => {
        getContractsManagement.mockResolvedValue([
            row('1', { totalValue: 1000, executedValue: 400 }),
            row('2', { totalValue: null, executedValue: 250 }),
            row('3', { totalValue: 500, executedValue: 0 }),
        ]);
        renderScreen();
        const r1 = await screen.findByTestId('contract-row-1');
        expect(within(r1).getByTestId('row-executed')).toHaveTextContent(/Aprovado.*400,00/);
        expect(within(screen.getByTestId('contract-row-2')).getByTestId('row-executed')).toHaveTextContent(/Aprovado.*250,00/);
        expect(within(screen.getByTestId('contract-row-3')).getByTestId('row-executed')).toHaveTextContent(/Aprovado.*0,00/);
    });

    it('não tem campo de pesquisa', async () => {
        getContractsManagement.mockResolvedValue([row('1')]);
        renderScreen();
        await screen.findByTestId('contract-row-1');
        expect(screen.queryByPlaceholderText(/Contrato ou cliente/)).toBeNull();
        expect(screen.queryByRole('textbox')).toBeNull();
    });

    it('card no estilo dos cards de Gestão Visitas: chips financeiros Contratado, Aprovado e Saldo', async () => {
        getContractsManagement.mockResolvedValue([row('1', { totalValue: 1000, executedValue: 400 })]);
        renderScreen();
        const r1 = await screen.findByTestId('contract-row-1');
        expect(within(r1).getByTestId('row-contracted')).toHaveTextContent(/Contratado.*1\.000,00/);
        expect(within(r1).getByTestId('row-executed')).toHaveTextContent(/Aprovado.*400,00/);
        expect(within(r1).getByTestId('row-balance')).toHaveTextContent(/Saldo.*600,00/);
        expect((r1.firstElementChild as HTMLElement).className).toMatch(/rounded-\[24px\]/);
    });

    describe('cards de vencimento filtram a lista', () => {
        const three = () => [
            row('far'),
            row('d10', { dateEnd: inDays(10) }),
            row('d45', { dateEnd: inDays(45) }),
        ];
        const card = (days: number) => screen.getByRole('button', { name: new RegExp(`Vencendo em ${days} dias`) });

        it('clicar em "Vencendo em 30 dias" mostra só quem vence até 30 dias e marca o filtro PRAZO', async () => {
            getContractsManagement.mockResolvedValue(three());
            renderScreen();
            await screen.findByTestId('contract-row-far');
            await userEvent.click(card(30));
            expect(screen.queryByTestId('contract-row-far')).toBeNull();
            expect(screen.queryByTestId('contract-row-d45')).toBeNull();
            expect(screen.getByTestId('contract-row-d10')).toBeInTheDocument();
            expect(within(screen.getByTestId('contracts-filters')).getByText('Até 30 dias')).toBeInTheDocument();
            expect(card(30)).toHaveAttribute('aria-pressed', 'true');
        });

        it('60 e 90 dias são acumulados: incluem os que vencem em 30', async () => {
            getContractsManagement.mockResolvedValue(three());
            renderScreen();
            await screen.findByTestId('contract-row-far');
            await userEvent.click(card(60));
            expect(screen.getByTestId('contract-row-d10')).toBeInTheDocument();
            expect(screen.getByTestId('contract-row-d45')).toBeInTheDocument();
            expect(screen.queryByTestId('contract-row-far')).toBeNull();
        });

        it('clicar de novo no mesmo card limpa o filtro', async () => {
            getContractsManagement.mockResolvedValue(three());
            renderScreen();
            await screen.findByTestId('contract-row-far');
            await userEvent.click(card(30));
            await userEvent.click(card(30));
            expect(screen.getByTestId('contract-row-far')).toBeInTheDocument();
            expect(card(30)).toHaveAttribute('aria-pressed', 'false');
        });

        it('o clique volta a situação para Ativos, que é o que o card conta', async () => {
            getContractsManagement.mockResolvedValue([
                row('d10', { dateEnd: inDays(10) }),
                row('off', { dateEnd: inDays(10), isAvailable: false }),
            ]);
            renderScreen();
            await screen.findByTestId('contract-row-d10');
            await userEvent.click(screen.getByText('SITUAÇÃO:'));
            await userEvent.click(within(await screen.findByRole('dialog')).getByText('Todos'));
            expect(screen.getByTestId('contract-row-off')).toBeInTheDocument();
            await userEvent.click(card(30));
            expect(screen.queryByTestId('contract-row-off')).toBeNull();
            expect(screen.getByTestId('contract-row-d10')).toBeInTheDocument();
        });
    });

    it('contrato sem valor contratado mostra o saldo (0 menos o aprovado), não traço', async () => {
        getContractsManagement.mockResolvedValue([
            row('2', { totalValue: null, executedValue: 250 }),
            row('3', { totalValue: 0, executedValue: 0 }),
        ]);
        renderScreen();
        const r2 = await screen.findByTestId('contract-row-2');
        expect(within(r2).getByTestId('row-balance')).toHaveTextContent(/Saldo.*250,00/);
        expect(within(r2).getByTestId('row-balance')).not.toHaveTextContent('—');
        expect(within(screen.getByTestId('contract-row-3')).getByTestId('row-balance')).toHaveTextContent(/Saldo.*0,00/);
        // o saldo total do painel continua fora dessa conta
        expect(screen.getByTestId('kpi-balance')).toHaveTextContent('0,00');
    });

    it('a linha dos vencimentos vem antes da linha de contratos, contratado, aprovado e saldo', async () => {
        getContractsManagement.mockResolvedValue([row('1')]);
        renderScreen();
        await screen.findByTestId('contract-row-1');
        const order = ['kpi-exp30', 'kpi-exp60', 'kpi-exp90', 'kpi-active', 'kpi-total', 'kpi-executed', 'kpi-balance']
            .map(id => screen.getByTestId(id));
        for (let i = 0; i < order.length - 1; i += 1) {
            expect(order[i].compareDocumentPosition(order[i + 1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        }
    });
});
