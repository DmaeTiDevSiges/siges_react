const mockFrom = jest.fn();
jest.mock('../core/supabase', () => ({ supabase: { from: (...a: unknown[]) => mockFrom(...a) } }));

import { companyJobsService } from './companyJobsService';

/** Construtor de consulta encadeável: toda chamada devolve ele mesmo; o await entrega `result`. */
const query = (result: unknown) => {
    const q: any = {};
    for (const m of ['select', 'insert', 'update', 'eq', 'not', 'order', 'range', 'single']) q[m] = jest.fn(() => q);
    q.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
    return q;
};

beforeEach(() => jest.clearAllMocks());

describe('companyJobsService', () => {
    it('mapeia a lista; excluído conta como inativo', async () => {
        mockFrom.mockReturnValue(query({
            data: [{ id: 1, company_id: 2, code: 'LID', description: 'Líder', is_available: true, is_deleted: true }],
            error: null,
        }));
        await expect(companyJobsService.getCompanyJobs()).resolves.toEqual([
            { id: '1', companyId: '2', code: 'LID', description: 'Líder', isAvailable: false },
        ]);
    });

    it('grava o código aparado e em maiúsculas ao criar e ao editar', async () => {
        const q = query({ error: null });
        mockFrom.mockReturnValue(q);
        await companyJobsService.createCompanyJob({ companyId: '2', code: ' tec-ii ', description: ' Técnico ', isAvailable: true });
        expect(q.insert).toHaveBeenCalledWith({ company_id: 2, code: 'TEC-II', description: 'Técnico', is_available: true });
        await companyJobsService.updateCompanyJob('7', { code: ' tec-ii ' });
        expect(q.update).toHaveBeenCalledWith({ code: 'TEC-II' });
        expect(q.eq).toHaveBeenCalledWith('id', '7');
    });

    it('traduz o erro de código repetido', async () => {
        mockFrom.mockReturnValue(query({ error: { code: '23505', message: 'duplicate key' } }));
        await expect(companyJobsService.createCompanyJob({ companyId: '2', code: 'A', description: 'B', isAvailable: true }))
            .rejects.toThrow('Já existe um cargo com este código nesta empresa.');
    });

    it('repassa a mensagem do banco nos demais erros, como Error', async () => {
        mockFrom.mockReturnValue(query({ error: { code: '23514', message: 'Cargo já registrado em visita.' } }));
        await expect(companyJobsService.updateCompanyJob('7', { description: 'x' }))
            .rejects.toThrow(new Error('Cargo já registrado em visita.'));
    });

    it('lê todos os vínculos além do limite de linhas', async () => {
        const first = Array.from({ length: 1000 }, (_, i) => ({ id: i + 1, company_job_id: 1 }));
        mockFrom
            .mockReturnValueOnce(query({ data: first, error: null }))
            .mockReturnValueOnce(query({ data: [{ id: 1001, company_job_id: 2 }], error: null }));
        const result = await companyJobsService.getUserCompanyJobs();
        expect(Object.keys(result)).toHaveLength(1001);
        expect(result['1001']).toBe('2');
    });

    it('lê os cargos registrados nas aprovações da visita', async () => {
        mockFrom.mockReturnValue(query({
            data: {
                ov_reported_company_job_id: null, ov_revised_company_job_id: null, ov_disapproved_company_job_id: null,
                ov_approved_company_job_id: 3, ov_approved_filed_company_job_id: null,
            },
            error: null,
        }));
        await expect(companyJobsService.getOrderVisitApprovalJobs('9')).resolves.toEqual({
            reported: null, revised: null, disapproved: null, approved: '3', approvedFiled: null,
        });
    });
});
