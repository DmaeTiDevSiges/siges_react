import React from 'react';
import { render, screen, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FilterBarResponsive } from './FilterBarResponsive';

jest.mock('../../hooks/useMediaQuery', () => ({ useMediaQuery: () => true }));
const mockGetTeams = jest.fn();
jest.mock('../../services/dataService', () => ({
    dataService: { getTeams: (...args: unknown[]) => mockGetTeams(...args) }
}));

const contracts = [
    { id: '1', description: 'Contrato A', clientCompanyId: '1', clientCompanyName: 'DMAE', clientDepartmentId: '9', providerCompanyId: '5', providerCompanyName: 'Prestadora A', providerDepartmentId: '50' },
    { id: '2', description: 'Contrato B', clientCompanyId: '1', clientCompanyName: 'DMAE', clientDepartmentId: '9', providerCompanyId: '6', providerCompanyName: 'Prestadora B', providerDepartmentId: '60' }
];
const teamsByDepartment: Record<string, any[]> = {
    '9': [{ id: '90', name: 'GOMIP', departmentId: '9', companyId: '1' }],
    '50': [{ id: '500', name: 'Equipe A', departmentId: '50', companyId: '5' }],
    '60': [{ id: '600', name: 'Equipe B', departmentId: '60', companyId: '6' }]
};
const options = { systems: [], unitTypes: [], units: [], sectors: [], orderObjects: [], orderTypes: [], contracts, teams: [], causeReasons: [], plans: [], subSystems: [], maintenancePlans: [] };

const Harness: React.FC<{ initial: Record<string, any>; onFilters: (f: Record<string, any>) => void }> = ({ initial, onFilters }) => {
    const [filters, setFilters] = React.useState(initial);
    React.useEffect(() => onFilters(filters), [filters, onFilters]);
    return (
        <>
            <button onClick={() => setFilters(prev => ({ ...prev, contractId: ['2'] }))}>trocar contrato</button>
            <FilterBarResponsive
                advancedFilters={filters}
                setAdvancedFilters={setFilters}
                filterSelectOptions={options}
                handleSystemChange={jest.fn()}
                handleParentUnitTypeChange={jest.fn()}
                handleOrderTypeChange={jest.fn()}
                handleSectorChange={jest.fn()}
                unitSubTypes={[]}
                assetTagSubOptions={[]}
                orderSubTypes={[]}
            />
        </>
    );
};

beforeEach(() => {
    mockGetTeams.mockReset();
    mockGetTeams.mockImplementation(async (_company: unknown, departmentId: string) => teamsByDepartment[departmentId] || []);
});

describe('FilterBarResponsive — EQ.RESPONSAVEL pelos contratos', () => {
    it('trocar o contrato tira da seleção as equipes do contrato anterior e as da contratante', async () => {
        const onFilters = jest.fn();
        render(
            <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
                <Harness initial={{ contractId: ['1'], responsibleTeamId: ['90', '500'] }} onFilters={onFilters} />
            </QueryClientProvider>
        );
        // A equipe da contratante (90) sai já no início: só valem as da prestadora.
        await waitFor(() => expect(onFilters.mock.calls.at(-1)![0].responsibleTeamId).toEqual(['500']));
        expect(mockGetTeams).not.toHaveBeenCalledWith(undefined, '9');

        act(() => { screen.getByText('trocar contrato').click(); });

        await waitFor(() => expect(onFilters.mock.calls.at(-1)![0].responsibleTeamId).toEqual([]));
        expect(mockGetTeams).toHaveBeenCalledWith(undefined, '60');
    });

    it('nenhum contrato selecionado agrupa as equipes de todos os contratos', async () => {
        const onFilters = jest.fn();
        render(
            <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
                <Harness initial={{ contractId: [], responsibleTeamId: ['500', '600'] }} onFilters={onFilters} />
            </QueryClientProvider>
        );
        await waitFor(() => expect(mockGetTeams).toHaveBeenCalledTimes(2));
        expect(onFilters.mock.calls.at(-1)![0].responsibleTeamId).toEqual(['500', '600']);
    });
});
