import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { FilterBarResponsive } from './FilterBarResponsive';

jest.mock('../../hooks/useMediaQuery', () => ({ useMediaQuery: () => true }));
// Equipes por contrato usam TanStack Query; aqui basta a lista plana.
jest.mock('../../hooks/useContractTeamOptions', () => ({ useContractTeamOptions: (_c: unknown, _s: unknown, fallback: unknown) => ({ options: fallback, loading: false, grouped: false }) }));

const contracts = [{ id: 1, description: 'Contrato A' }, { id: 2, description: 'Contrato B' }];
const options = { systems: [], unitTypes: [], units: [], sectors: [], orderObjects: [], orderTypes: [], contracts, teams: [], causeReasons: [], plans: [], subSystems: [], maintenancePlans: [] };
const baseProps = {
    advancedFilters: { contractId: ['1'] } as Record<string, any>,
    setAdvancedFilters: jest.fn(),
    filterSelectOptions: options,
    handleSystemChange: jest.fn(),
    handleParentUnitTypeChange: jest.fn(),
    handleOrderTypeChange: jest.fn(),
    handleSectorChange: jest.fn(),
    unitSubTypes: [],
    assetTagSubOptions: [],
    orderSubTypes: [],
};

const openContractModal = () => fireEvent.click(screen.getByText('CONTRATO:'));
const applied = (set: jest.Mock) => set.mock.calls[0][0]({ contractId: ['1'], unitId: ['9'] });

beforeEach(() => jest.clearAllMocks());

describe('FilterBarResponsive — singleContract', () => {
    it('escolher um contrato substitui o anterior e fecha o modal', () => {
        const set = jest.fn();
        render(<FilterBarResponsive {...baseProps} setAdvancedFilters={set} singleContract />);
        openContractModal();
        expect(screen.queryByText('Confirmar')).toBeNull(); // modo único confirma ao escolher
        fireEvent.click(screen.getByText('Contrato B'));
        expect(applied(set)).toEqual({ contractId: ['2'], unitId: ['9'] });
    });

    it('não oferece botão de limpar no filtro Contrato (obrigatório)', () => {
        const { rerender } = render(<FilterBarResponsive {...baseProps} />);
        expect(screen.getAllByLabelText(/^Limpar filtro/).length).toBe(1);
        rerender(<FilterBarResponsive {...baseProps} singleContract />);
        expect(screen.queryByLabelText(/^Limpar filtro/)).toBeNull();
    });

    it('sem a prop, continua multisseleção com Confirmar', () => {
        render(<FilterBarResponsive {...baseProps} />);
        openContractModal();
        expect(screen.getByText('Confirmar')).toBeTruthy();
    });
});
