/** Servidor simulado dos testes de pesquisa de unidades sem internet. */
const online = <T>(value: T) => async (..._args: unknown[]): Promise<T> => value;

export const api: Record<string, (...args: any[]) => Promise<any>> = {
    getSystemsParent: online([{ id: '1', description: 'Pluvial' }]),
    getSystems: online([{ id: '11', parentId: '1' }]),
    getUnitTypesParent: online([{ id: '2', description: 'EBAP' }]),
    getUnitTypes: online([{ id: '21', parentId: '2' }]),
    getUnitsStatuses: online([{ id: 3, description: 'Ativa' }]),
    getClients: online([{ id: '5', name: 'DMAE', status: 'active' }]),
    getUnitsForSearch: online([{ id: 100, description_full: 'EBAP 11B' }]),
};
