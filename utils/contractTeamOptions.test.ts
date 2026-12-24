import { buildContractTeamOptions, contractTeamScope, TEAM_COMPANY_GROUP_PREFIX } from './contractTeamOptions';

const G = TEAM_COMPANY_GROUP_PREFIX;
const contracts = [
    { id: '1', clientCompanyId: '1', clientCompanyName: 'DMAE', clientDepartmentId: '9', providerCompanyId: '5', providerCompanyName: 'Prestadora A', providerDepartmentId: '50' },
    { id: '2', clientCompanyId: '1', clientCompanyName: 'DMAE', clientDepartmentId: '9', providerCompanyId: '6', providerCompanyName: 'Prestadora B', providerDepartmentId: '60' },
    { id: '3', clientCompanyId: '1', clientDepartmentId: '10', providerCompanyId: '7' }
];

describe('contractTeamScope', () => {
    it('só as prestadoras dos contratos selecionados, sem a contratante', () => {
        const scope = contractTeamScope(contracts, ['1', '2']);
        expect(scope.departmentIds).toEqual(['50', '60']);
        expect(scope.companies).toEqual([
            { id: '5', name: 'Prestadora A' },
            { id: '6', name: 'Prestadora B' }
        ]);
        expect(scope.companyIdsWithoutDepartment).toEqual([]);
    });

    it('sem contrato selecionado não há escopo', () => {
        expect(contractTeamScope(contracts, []).companies).toEqual([]);
    });

    it('prestadora sem departamento no contrato é buscada pela empresa', () => {
        const scope = contractTeamScope(contracts, ['3']);
        expect(scope.departmentIds).toEqual([]);
        expect(scope.companyIdsWithoutDepartment).toEqual(['7']);
        expect(scope.companies).toEqual([{ id: '7', name: 'Empresa 7' }]);
    });
});

describe('buildContractTeamOptions', () => {
    const scope = contractTeamScope(contracts, ['1', '2']);

    it('agrupa por prestadora, mantém a hierarquia e ignora equipe de outra empresa', () => {
        const options = buildContractTeamOptions(scope, [
            { id: 90, name: 'GOMIP', departmentId: '9', companyId: '1' },
            { id: 200, name: 'Equipe A', departmentId: '50', companyId: '5' },
            { id: 201, name: 'Equipe A1', departmentId: '50', companyId: '5', parentId: 200 },
            { id: 202, name: 'Equipe A2', departmentId: '50', companyId: '5', parentId: 999 },
            { id: 300, name: 'Equipe B', departmentId: '60' },
            { id: 300, name: 'Equipe B', departmentId: '60' }
        ]);
        expect(options).toEqual([
            { value: `${G}5`, label: 'Prestadora A', isGroup: true },
            { value: '200', label: 'Equipe A', parentId: `${G}5` },
            { value: '201', label: 'Equipe A1', parentId: '200' },
            { value: '202', label: 'Equipe A2', parentId: `${G}5` },
            { value: `${G}6`, label: 'Prestadora B', isGroup: true },
            { value: '300', label: 'Equipe B', parentId: `${G}6` }
        ]);
    });

    it('prestadora sem equipe não aparece', () => {
        const options = buildContractTeamOptions(scope, [{ id: 200, name: 'Equipe A', departmentId: '50', companyId: '5' }]);
        expect(options.map(o => o.value)).toEqual([`${G}5`, '200']);
    });
});
