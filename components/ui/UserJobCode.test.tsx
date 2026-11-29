import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockData = { getCompanyJobs: jest.fn(), getUserCompanyJobs: jest.fn() };
jest.mock('../../services/dataService', () => ({ dataService: mockData }));

import { UserJobCode } from './UserJobCode';

const renderCode = (ui: React.ReactElement) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
};

beforeEach(() => {
    jest.clearAllMocks();
    mockData.getCompanyJobs.mockResolvedValue([
        { id: '1', companyId: '1', code: 'LID', description: 'Líder', isAvailable: true },
        { id: '2', companyId: '1', code: 'TEC-II', description: 'Técnico II', isAvailable: true },
    ]);
    mockData.getUserCompanyJobs.mockResolvedValue({ '10': '2' });
});

const loaded = () => waitFor(() => expect(mockData.getUserCompanyJobs).toHaveBeenCalled());

describe('UserJobCode', () => {
    it('mostra o código do cargo atual do usuário', async () => {
        renderCode(<UserJobCode userId="10" />);
        expect(await screen.findByText('TEC-II')).toBeTruthy();
    });

    it('com descrição mostra o código e o nome do cargo', async () => {
        const { container } = renderCode(<UserJobCode userId="10" withDescription />);
        expect(await screen.findByText('TEC-II')).toBeTruthy();
        expect(container.textContent).toBe('TEC-II · Técnico II');
    });

    it('membro de visita usa o cargo registrado', async () => {
        renderCode(<UserJobCode member={{ userId: '10', companyJobId: '1' }} />);
        expect(await screen.findByText('LID')).toBeTruthy();
        expect(screen.queryByText('TEC-II')).toBeNull();
    });

    it('registro sem cargo não renderiza nada', async () => {
        const { container } = renderCode(<UserJobCode member={{ userId: '10', companyJobId: null }} />);
        await loaded();
        expect(container.innerHTML).toBe('');
    });

    it('usuário sem cargo não deixa linha vazia', async () => {
        const { container } = renderCode(<UserJobCode userId="11" />);
        await loaded();
        expect(container.innerHTML).toBe('');
    });
});
