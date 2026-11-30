const mockData = { getCompanyJobs: jest.fn(), getUserCompanyJobs: jest.fn() };
jest.mock('../dataService', () => ({ dataService: mockData }));

import { EMPTY_JOB_DIRECTORY, loadJobDirectory } from './jobDirectory';

beforeEach(() => jest.clearAllMocks());

describe('loadJobDirectory', () => {
    it('junta cargos e vínculos', async () => {
        const jobs = [{ id: '1', companyId: '1', code: 'LID', description: 'Líder', isAvailable: true }];
        mockData.getCompanyJobs.mockResolvedValue(jobs);
        mockData.getUserCompanyJobs.mockResolvedValue({ '10': '1' });
        await expect(loadJobDirectory()).resolves.toEqual({ jobs, userJobs: { '10': '1' } });
    });
    it('diretório vazio em caso de erro', async () => {
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        mockData.getCompanyJobs.mockRejectedValue(new Error('sem rede'));
        mockData.getUserCompanyJobs.mockResolvedValue({});
        await expect(loadJobDirectory()).resolves.toEqual(EMPTY_JOB_DIRECTORY);
    });
});
