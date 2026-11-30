import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockData = { getCompanyJobs: jest.fn(), getUserCompanyJobs: jest.fn() };
jest.mock('../../services/dataService', () => ({ dataService: mockData }));

import { ProfileJobField } from './ProfileJobField';

const renderField = (props: Partial<React.ComponentProps<typeof ProfileJobField>> = {}) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const onChange = jest.fn();
    render(
        <QueryClientProvider client={client}>
            <ProfileJobField userId="10" companyId="1" value={undefined} onChange={onChange} disabled={false} {...props} />
        </QueryClientProvider>,
    );
    return { onChange };
};

const shows = (text: string) => waitFor(() => expect(screen.getByRole('combobox').textContent).toContain(text));
const open = () => fireEvent.click(screen.getByRole('combobox'));
const optionNames = () => screen.getAllByRole('option').map(o => o.textContent?.replace(/check$/, '').trim()); // "check" = ícone da escolhida

beforeEach(() => {
    jest.clearAllMocks();
    mockData.getCompanyJobs.mockResolvedValue([
        { id: '1', companyId: '1', code: 'LID', description: 'Líder', isAvailable: true },
        { id: '2', companyId: '1', code: 'ANT', description: 'Antigo', isAvailable: false },
        { id: '3', companyId: '2', code: 'OUT', description: 'Outro', isAvailable: true },
    ]);
    mockData.getUserCompanyJobs.mockResolvedValue({ '10': '1' });
});

describe('ProfileJobField', () => {
    it('mostra o cargo atual quando o campo não foi mexido', async () => {
        renderField();
        await shows('LID - Líder');
    });

    it('oferece só os cargos ativos da empresa, além de Nenhum', async () => {
        renderField();
        await shows('LID - Líder');
        open();
        expect(optionNames()).toEqual(['Nenhum', 'LID - Líder']);
    });

    it('cargo inativo já vinculado continua aparecendo', async () => {
        mockData.getUserCompanyJobs.mockResolvedValue({ '10': '2' });
        renderField();
        await shows('ANT - Antigo');
        open();
        expect(optionNames()).toEqual(['Nenhum', 'LID - Líder', 'ANT - Antigo']);
    });

    it('escolher Nenhum devolve texto vazio', async () => {
        const { onChange } = renderField();
        await shows('LID - Líder');
        open();
        fireEvent.click(screen.getByRole('option', { name: 'Nenhum' }));
        await waitFor(() => expect(onChange).toHaveBeenCalledWith(''));
    });
});
