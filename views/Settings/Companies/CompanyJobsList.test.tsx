import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockData = {
    getCompanies: jest.fn(),
    getCompanyJobs: jest.fn(),
    createCompanyJob: jest.fn(),
    updateCompanyJob: jest.fn(),
};
jest.mock('../../../services/dataService', () => ({ dataService: mockData }));
const mockToast = { success: jest.fn(), error: jest.fn() };
jest.mock('sonner', () => ({ toast: mockToast }));

import { CompanyJobsList } from './CompanyJobsList';

const renderList = (companyId?: string) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={client}>
            <CompanyJobsList companyId={companyId} />
        </QueryClientProvider>,
    );
};

const chooseCompany = async (id: string) => {
    await waitFor(() => expect(document.querySelector(`select option[value="${id}"]`)).not.toBeNull(), { timeout: 5000 });
    fireEvent.click(screen.getByRole('combobox', { name: 'Empresa' }));
    fireEvent.click(await screen.findByRole('option', { name: id === '1' ? 'Empresa A' : 'Empresa B' }));
};

beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockData.getCompanies.mockResolvedValue([{ id: '1', name: 'Empresa A' }, { id: '2', name: 'Empresa B' }]);
    mockData.getCompanyJobs.mockResolvedValue([
        { id: '10', companyId: '1', code: 'LID', description: 'Líder', isAvailable: true },
        { id: '20', companyId: '2', code: 'OUT', description: 'Outro', isAvailable: true },
    ]);
    mockData.createCompanyJob.mockResolvedValue(undefined);
    mockData.updateCompanyJob.mockResolvedValue(undefined);
});

const fillForm = async () => {
    fireEvent.click(screen.getByTitle('Novo Cargo'));
    fireEvent.change(await screen.findByPlaceholderText('Ex: TEC-II'), { target: { value: 'aux' } });
    fireEvent.change(screen.getByPlaceholderText('Ex: Técnico II'), { target: { value: 'Auxiliar' } });
    fireEvent.click(screen.getByRole('button', { name: /salvar/i }));
};

describe('CompanyJobsList', () => {
    it('sem empresa selecionada não lista nem permite criar', async () => {
        renderList();
        expect(await screen.findByText('Selecione uma empresa')).toBeTruthy();
        expect(screen.queryByTitle('Novo Cargo')).toBeNull();
        expect(screen.queryByText('Líder')).toBeNull();
    });

    it('lista só os cargos da empresa escolhida', async () => {
        renderList();
        await chooseCompany('1');
        expect(await screen.findByText('Líder')).toBeTruthy();
        expect(screen.getByText('LID')).toBeTruthy();
        expect(screen.queryByText('Outro')).toBeNull();
    });

    it('dentro da empresa lista e cria sem pedir a empresa', async () => {
        renderList('2');
        expect(await screen.findByText('Outro')).toBeTruthy();
        expect(screen.queryByLabelText('Empresa')).toBeNull();
        expect(screen.queryByText('Líder')).toBeNull();
        expect(mockData.getCompanies).not.toHaveBeenCalled();
        await fillForm();
        await waitFor(() => expect(mockData.createCompanyJob).toHaveBeenCalledWith(
            { companyId: '2', code: 'AUX', description: 'Auxiliar', isAvailable: true },
        ));
    });

    it('limita a descrição a 80 caracteres (cabe no relatório de visita)', async () => {
        renderList();
        await chooseCompany('1');
        await screen.findByText('Líder');
        fireEvent.click(screen.getByTitle('Novo Cargo'));
        expect(await screen.findByPlaceholderText('Ex: Técnico II')).toHaveAttribute('maxlength', '80');
    });

    it('cria cargo na empresa selecionada', async () => {
        renderList();
        await chooseCompany('1');
        await screen.findByText('Líder');
        await fillForm();
        await waitFor(() => expect(mockData.createCompanyJob).toHaveBeenCalledWith(
            { companyId: '1', code: 'AUX', description: 'Auxiliar', isAvailable: true },
        ));
    });

    it('mostra o erro do banco ao salvar e mantém o formulário aberto', async () => {
        mockData.createCompanyJob.mockRejectedValue(new Error('Já existe um cargo com este código nesta empresa.'));
        renderList();
        await chooseCompany('1');
        await screen.findByText('Líder');
        await fillForm();
        await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith('Já existe um cargo com este código nesta empresa.'));
        expect(screen.getByPlaceholderText('Ex: TEC-II')).toBeTruthy();
    });

    it('ativa e inativa pelo selo', async () => {
        renderList();
        await chooseCompany('1');
        await screen.findByText('Líder');
        fireEvent.click(screen.getByTitle('Inativar cargo'));
        await waitFor(() => expect(mockData.updateCompanyJob).toHaveBeenCalledWith('10', { isAvailable: false }));
    });
});
