import { buildClientNameMap, buildDepartmentNameMap, departmentNameOf } from './contractDepartments';

describe('contractDepartments', () => {
    const rows = [
        { id: 5, description: 'Manutencao' },
        { id: '6', description: 'Operacao' },
    ];

    it('monta o mapa id -> descrição do departamento, com ids numéricos ou texto', () => {
        const map = buildDepartmentNameMap(rows);
        expect(departmentNameOf(map, 5)).toBe('Manutencao');
        expect(departmentNameOf(map, '6')).toBe('Operacao');
    });

    it('id inexistente, nulo ou indefinido não resolve para nenhum nome', () => {
        const map = buildDepartmentNameMap(rows);
        expect(departmentNameOf(map, 99)).toBeUndefined();
        expect(departmentNameOf(map, null)).toBeUndefined();
        expect(departmentNameOf(map, undefined)).toBeUndefined();
    });

    it('sem linhas (consulta falhou) devolve mapa vazio em vez de quebrar', () => {
        expect(departmentNameOf(buildDepartmentNameMap(null), 5)).toBeUndefined();
        expect(departmentNameOf(buildDepartmentNameMap(undefined), 5)).toBeUndefined();
    });
});

describe('buildClientNameMap', () => {
    it('mapeia id do cliente -> nome (coluna name, não description)', () => {
        const map = buildClientNameMap([{ id: 3, name: 'DMAE' }, { id: '4', name: 'Prefeitura' }]);
        expect(departmentNameOf(map, 3)).toBe('DMAE');
        expect(departmentNameOf(map, '4')).toBe('Prefeitura');
    });

    it('cliente sem nome, id inexistente ou lista nula não resolvem', () => {
        const map = buildClientNameMap([{ id: 3, name: null }]);
        expect(departmentNameOf(map, 3)).toBeUndefined();
        expect(departmentNameOf(map, 9)).toBeUndefined();
        expect(departmentNameOf(buildClientNameMap(null), 3)).toBeUndefined();
    });
});
