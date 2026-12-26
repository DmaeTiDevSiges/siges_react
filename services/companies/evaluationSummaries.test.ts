let mockRows: { ov_id: number; was_applied: boolean; weight: number }[] = [];
let mockError: Error | null = null;
const mockIn = jest.fn(async (_column: string, ids: string[]) => ({
    data: mockError ? null : mockRows.filter(r => ids.includes(String(r.ov_id))),
    error: mockError,
}));
jest.mock('../core/supabase', () => ({ supabase: { from: () => ({ select: () => ({ in: mockIn }) }) } }));

import { evaluationService } from './evaluationService';

beforeEach(() => {
    mockRows = [];
    mockError = null;
    mockIn.mockClear();
});

it('resume por visita e deixa de fora a que não foi avaliada', async () => {
    mockRows = [
        { ov_id: 1, was_applied: true, weight: 2 },
        { ov_id: 1, was_applied: true, weight: 1 },
        { ov_id: 1, was_applied: false, weight: 5 },
        { ov_id: 2, was_applied: false, weight: 5 },
    ];
    await expect(evaluationService.getVisitEvaluationSummaries(['1', '2', '3'])).resolves.toEqual({
        1: { total: 3, failed: 2, points: 3 },
        2: { total: 1, failed: 0, points: 0 },
    });
});

it('divide a lista longa em consultas menores, sem perder visita', async () => {
    const ids = Array.from({ length: 60 }, (_, i) => String(i + 1));
    mockRows = ids.map(id => ({ ov_id: Number(id), was_applied: false, weight: 1 }));
    expect(Object.keys(await evaluationService.getVisitEvaluationSummaries(ids))).toHaveLength(60);
    expect(mockIn).toHaveBeenCalledTimes(3);
});

it('sem visitas não consulta; erro do banco não vira "sem avaliação"', async () => {
    await expect(evaluationService.getVisitEvaluationSummaries([])).resolves.toEqual({});
    expect(mockIn).not.toHaveBeenCalled();
    mockError = new Error('falhou');
    await expect(evaluationService.getVisitEvaluationSummaries(['1'])).rejects.toThrow('falhou');
});
