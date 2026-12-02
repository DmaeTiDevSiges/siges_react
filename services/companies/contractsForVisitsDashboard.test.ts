import { loadContractsForVisitsDashboard } from './contractsForVisitsDashboard';

const c = (id: string, description: string) => ({ id, description }) as any;

describe('loadContractsForVisitsDashboard', () => {
    it('admin vê todos os contratos, em ordem alfabética', async () => {
        const loaders = { all: jest.fn().mockResolvedValue([c('2', 'Zeta'), c('1', 'alfa')]), managed: jest.fn() };

        const result = await loadContractsForVisitsDashboard('7', true, loaders);

        expect(loaders.all).toHaveBeenCalled();
        expect(loaders.managed).not.toHaveBeenCalled();
        expect(result.map(x => x.id)).toEqual(['1', '2']);
    });

    it('demais usuários veem só contratos em que são manager ou viewer', async () => {
        const loaders = { all: jest.fn(), managed: jest.fn().mockResolvedValue([c('5', 'Beta'), c('4', 'Alfa')]) };

        const result = await loadContractsForVisitsDashboard('7', false, loaders);

        expect(loaders.managed).toHaveBeenCalledWith('7');
        expect(loaders.all).not.toHaveBeenCalled();
        expect(result.map(x => x.id)).toEqual(['4', '5']);
    });
});
