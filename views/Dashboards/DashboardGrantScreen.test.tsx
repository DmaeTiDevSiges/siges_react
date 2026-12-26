import React from 'react';
import { render, screen } from '@testing-library/react';
import { GrantDashboardScreen } from './DashboardGrantScreen';
import { getBrazilDateInputValue } from '../../utils/formatters';

const mockYear = getBrazilDateInputValue().slice(0, 4);

jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: true }) }));
jest.mock('../../components/filters/CompactFilterBar', () => ({ CompactFilterBar: () => null }));
jest.mock('../../components/ui/FilterBarResponsive', () => ({ FilterBarResponsive: () => null }));
jest.mock('../../hooks/useClientScope', () => ({ useClientScope: () => ({ clientIds: undefined, scopeReady: true }) }));
jest.mock('../../services/dataService', () => {
    const handlers: Record<string, unknown> = {
        getAssetTags: async () => [{ id: '1', description: 'Bombeamento' }],
        getOrdersVisitsView: async () => ({
            data: [
                { o_id: 1, o_mask: '1/26', o_unit_id: 1, o_unit_description: 'Unidade A', ov_o_status_id: 4, ov_id: 1, ov_processing_id: 5, ov_started_at: `${mockYear}-03-10T08:00:00`, ov_ended_at: `${mockYear}-03-20T08:00:00` },
                { o_id: 2, o_mask: '2/26', o_unit_id: 2, o_unit_description: 'Unidade B', ov_o_status_id: 4, ov_id: 2, ov_processing_id: 5, ov_started_at: `${Number(mockYear) - 1}-11-10T08:00:00`, ov_ended_at: `${mockYear}-01-20T08:00:00` },
            ],
            count: 2,
        }),
    };
    return { dataService: new Proxy({}, { get: (_target, name: string) => handlers[name] ?? (async () => []) }) };
});

beforeEach(() => localStorage.clear());

describe('Cronograma: grade', () => {
    it('as barras ficam em camada própria, abaixo da coluna Unidades e do cabeçalho', async () => {
        render(<GrantDashboardScreen />);
        const bar = await screen.findByLabelText(/^OS 1\/26/);
        bar.focus();
        const cell = bar.closest('td')!;
        expect(cell).toHaveClass('isolate');
        expect(cell.className).not.toMatch(/\bz-/);
    });

    it('a tabela não estica as semanas em tela larga', async () => {
        render(<GrantDashboardScreen />);
        const table = (await screen.findByLabelText(/^OS 1\/26/)).closest('table')!;
        expect(table).toHaveClass('w-max');
        expect(table).not.toHaveClass('w-full');
    });

    it('a seta de "começou no ano anterior" cabe dentro da grade', async () => {
        render(<GrantDashboardScreen />);
        const arrow = await screen.findByLabelText(`Começou em ${Number(mockYear) - 1}`);
        expect(arrow.parentElement).toHaveStyle({ left: '8px' });
    });
});
