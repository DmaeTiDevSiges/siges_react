import React from 'react';
import { render, screen } from '@testing-library/react';
import { FilterBarResponsive } from '../ui/FilterBarResponsive';
import { buildFilterFields } from './filterFields';

jest.mock('../../hooks/useMediaQuery', () => ({ useMediaQuery: () => true }));
jest.mock('../../hooks/useContractTeamOptions', () => ({ useContractTeamOptions: (_c: unknown, _s: unknown, fallback: unknown) => ({ options: fallback, loading: false, grouped: false }) }));

const KEY_BY_BAR_LABEL: Record<string, string> = {
    'SISTEMA': 'systemParentId', 'SUB-SISTEMA': 'systemId', 'TIPO UNIDADE': 'unitTypeParentId', 'SUB-TIPO UNIDADE': 'unitTypeId',
    'UNIDADES': 'unitId', 'SETORES': 'assetTagId', 'POSIÇÕES': 'assetTagSubId', 'FINALIDADE': 'orderObjectId',
    'TIPO OS': 'orderTypeId', 'SUB-TIPO OS': 'orderTypeSubId', 'CONTRATO': 'contractId', 'CAUSA': 'causeReasonId',
    'PLANO': 'orderPlanId', 'PMP': 'maintenancePlanId', 'EQ.SOLICITANTE': 'orderTeamId', 'EQ.RESPONSAVEL': 'responsibleTeamId',
    'DOCUMENTO': 'requestedServicesDoc',
};
const options = { systems: [], unitTypes: [], units: [], sectors: [], orderObjects: [], orderTypes: [], contracts: [], teams: [], causeReasons: [], plans: [], subSystems: [], maintenancePlans: [] };
const parents = { systemParentId: ['1'], unitTypeParentId: ['1'], orderTypeId: ['1'], assetTagId: ['1'] };
const noop = () => {};

it.each([
    ["OS's", {}],
    ["OS's, prestadora", { hiddenFilters: ['systemParentId', 'systemId', 'unitTypeParentId', 'unitTypeId', 'orderObjectId', 'causeReasonId', 'orderPlanId', 'orderTeamId'] }],
    ['Visitas', { hiddenFilters: ['orderTeamId'] }],
    ["SS's", { hiddenFilters: ['orderObjectId', 'contractId', 'orderPlanId', 'responsibleTeamId'], showDocumentFilter: true }],
    ['Cronograma', { showMaintenancePlanFilter: true }],
])('%s: os mesmos filtros nas duas versões', (_name, config) => {
    render(
        <FilterBarResponsive
            advancedFilters={parents} setAdvancedFilters={noop} filterSelectOptions={options}
            handleSystemChange={noop} handleParentUnitTypeChange={noop} handleOrderTypeChange={noop} handleSectorChange={noop}
            unitSubTypes={[]} assetTagSubOptions={[]} orderSubTypes={[]} {...config}
        />
    );
    const inBar = Object.entries(KEY_BY_BAR_LABEL).filter(([label]) => screen.queryByText(`${label}:`)).map(([, key]) => key);
    const inPanel = buildFilterFields({ filterSelectOptions: options, unitSubTypes: [], assetTagSubOptions: [], orderSubTypes: [], responsibleTeamOptions: [], ...config }, parents).map(f => f.key);
    expect(inBar.length).toBeGreaterThan(5);
    expect([...inPanel].sort()).toEqual([...inBar].sort());
});
