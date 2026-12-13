import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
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

    it('filtro "Até 30 dias" mantém só o contrato que vence nesse prazo', async () => {
        getContractsManagement.mockResolvedValue([row('1'), row('2', { dateEnd: inDays(10) })]);
        renderScreen();
        await screen.findByTestId('contract-row-1');
        fireEvent.click(screen.getByRole('button', { name: 'Até 30 dias' }));
        expect(screen.queryByTestId('contract-row-1')).toBeNull();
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
});
