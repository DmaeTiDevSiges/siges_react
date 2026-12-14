import React from 'react';
import { render, screen } from '@testing-library/react';
import { ContractExecutionTab } from './ContractExecutionTab';
import type { ContractManagementRow } from '../../services/companies/contractsManagement';

const row = (over: Partial<ContractManagementRow> = {}): ContractManagementRow => ({
    contractId: '1',
    code: 'C-1',
    clientName: 'Cliente',
    managerNames: ['Gestor'],
    logoUrl: null,
    isAvailable: true,
    dateStart: '2026-01-01T00:00:00',
    dateEnd: '2027-12-31T00:00:00',
    totalValue: 1000,
    executedValue: 400,
    visitsCount: 3,
    monthly: [],
    ...over,
});

describe('ContractExecutionTab', () => {
    it('mostra contratado, executado, saldo e percentual', () => {
        render(<ContractExecutionTab row={row()} />);
        expect(screen.getByTestId('exec-total')).toHaveTextContent('1.000,00');
        expect(screen.getByText('Aprovado')).toBeInTheDocument();
        expect(screen.getByTestId('exec-executed')).toHaveTextContent('400,00');
        expect(screen.getByTestId('exec-balance')).toHaveTextContent('600,00');
        expect(screen.getByTestId('exec-ratio')).toHaveTextContent('40%');
        expect(screen.getByTestId('exec-visits')).toHaveTextContent('3');
    });

    it('sem série mensal mostra estado vazio em vez de gráfico', () => {
        render(<ContractExecutionTab row={row({ monthly: [] })} />);
        expect(screen.getByText('Sem execução registrada.')).toBeInTheDocument();
    });

    it('com série mensal lista cada mês com seu valor', () => {
        render(<ContractExecutionTab row={row({ monthly: [{ month: '2026-11', value: 150 }, { month: '2026-12', value: 250 }] })} />);
        expect(screen.getByText('11/2026')).toBeInTheDocument();
        expect(screen.getByText(/150,00/)).toBeInTheDocument();
        expect(screen.getByText('12/2026')).toBeInTheDocument();
        expect(screen.getByText(/250,00/)).toBeInTheDocument();
    });

    it('sem valor contratado mostra traço e não NaN', () => {
        render(<ContractExecutionTab row={row({ totalValue: null })} />);
        expect(screen.getByTestId('exec-ratio')).toHaveTextContent('—');
        expect(screen.getByTestId('exec-balance')).toHaveTextContent('400,00');
        expect(document.body.textContent).not.toMatch(/NaN|Infinity/);
    });
});
