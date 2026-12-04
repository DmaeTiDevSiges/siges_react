import { loadCompletedAlerts } from './visitReportAlerts';

describe('loadCompletedAlerts', () => {
    it('só os concluídos neste ativo da visita; falha de leitura não derruba o relatório', async () => {
        const fetch = jest.fn(async (assetId: string) => {
            if (assetId === 'b') throw new Error('offline');
            return [
                { id: '1', isDone: true, ovaId: '10', isDeleted: false },
                { id: '2', isDone: true, ovaId: '99', isDeleted: false },
                { id: '3', isDone: false, ovaId: '10', isDeleted: false },
                { id: '4', isDone: true, ovaId: '10', isDeleted: true },
            ] as any;
        });
        const map = await loadCompletedAlerts([{ id: '10', assetId: 'a' }, { id: '11', assetId: 'b' }], fetch);
        expect(map['10'].map(a => a.id)).toEqual(['1']);
        expect(map['11']).toEqual([]);
    });
});
