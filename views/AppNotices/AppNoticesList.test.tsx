import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppNoticesList } from './AppNoticesList';
import { dataService } from '../../services/dataService';
import { AppNoticeTicker } from '../../components/appNotices/AppNoticeTicker';

const mockCan = { create: true };
jest.mock('../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({
        canView: () => true,
        canSearch: () => true,
        canCreate: () => mockCan.create,
        canEdit: () => true,
        canDelete: () => true,
    }),
}));

const mockListNotices = jest.fn();
const mockCreateNotice = jest.fn();
const mockUpdateNotice = jest.fn();
const mockDeleteNotice = jest.fn();
jest.mock('../../services/core/appNoticesService', () => ({
    appNoticesService: {
        getActiveNotices: async () => [{
            ...makeNotice(1),
            isActive: true,
            viewStartDate: '2020-01-01T00:00:00',
            viewEndDate: '2099-01-01T00:00:00',
        }],
        listNotices: (...args: unknown[]) => mockListNotices(...args),
        createNotice: (...args: unknown[]) => mockCreateNotice(...args),
        updateNotice: (...args: unknown[]) => mockUpdateNotice(...args),
        deleteNotice: (...args: unknown[]) => mockDeleteNotice(...args),
        getCategories: async () => [
            { id: 1, code: 'a', label: 'Operacional', color: '#111111' },
            { id: 2, code: 'b', label: 'Meteorológico', color: '#222222' },
        ],
        getSeverities: async () => [
            { id: 1, code: 'a', label: 'Informativo', color: '#111111' },
            { id: 3, code: 'c', label: 'Crítico', color: '#333333' },
        ],
    },
}));
jest.mock('../../services/dataService', () => ({
    dataService: {
        incrementViewCount: async () => 8,
        getNoticeWorkersSummaryByNotices: async () => [],
        getNoticeWorkerPeriods: async () => [
            { id: 11, noticeId: 1, label: 'Escala 1', startDate: '2026-07-17T08:00:00', endDate: '2026-07-18T08:00:00', positionIndex: 0, createdAt: '', updatedAt: '' },
        ],
        getNoticeWorkers: async () => [
            { id: 1, noticeId: 1, companyId: 5, unitId: 9, workersExtraAmount: 3, workersPeriodId: 11, unitSystemParentId: 7, unitDescription: 'Bomba Centro', companyName: 'Empreiteira X', companyLogoUrl: 'https://img/x.png', createdAt: '', updatedAt: '' },
            { id: 2, noticeId: 1, companyId: 5, unitId: 10, workersExtraAmount: 4, workersPeriodId: 11, unitSystemParentId: 99, companyName: 'Empreiteira X', createdAt: '', updatedAt: '' },
        ],
        getSystemsParent: async () => [{ id: '7', description: 'Drenagem Urbana' }],
    },
}));

const makeNotice = (id: number) => ({
    id,
    title: `Aviso ${id}`,
    message: `Mensagem ${id}`,
    categoryId: 2,
    severityId: 3,
    startDate: '2026-07-17T08:00:00',
    endDate: '2026-08-02T23:59:00',
    viewStartDate: '2026-07-17T08:00:00',
    viewEndDate: '2026-08-02T23:59:00',
    dashboards: ['orders'],
    systemParentIds: [7],
    systemParentNames: ['Drenagem Urbana'],
    isActive: false,
    createdAt: '2026-07-17T08:00:00',
});

const setTotal = (total: number) => {
    const all = Array.from({ length: total }, (_, i) => makeNotice(i + 1));
    mockListNotices.mockImplementation(async ({ pageSize = 20 }: { pageSize?: number } = {}) => ({
        notices: all.slice(0, pageSize),
        total,
    }));
};

beforeEach(() => {
    jest.clearAllMocks();
    mockCan.create = true;
    setTotal(1);
    mockCreateNotice.mockResolvedValue(makeNotice(99));
});

describe('AppNoticesList: duplicar aviso', () => {
    it('abre o formulário com os dados copiados e datas novas, e cria outro aviso', async () => {
        render(<AppNoticesList />);
        fireEvent.click(await screen.findByTitle('Duplicar'));

        expect(await screen.findByText('Duplicar Aviso')).toBeInTheDocument();
        expect(await screen.findByLabelText('Título *')).toHaveValue('Aviso 1');
        expect(mockCreateNotice).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Criar Aviso' }));
        await waitFor(() => expect(mockCreateNotice).toHaveBeenCalledTimes(1));

        const input = mockCreateNotice.mock.calls[0][0];
        expect(input).toMatchObject({
            title: 'Aviso 1',
            message: 'Mensagem 1',
            categoryId: 2,
            severityId: 3,
            dashboards: ['orders'],
            systemParentIds: [7],
        });
        const start = new Date(input.startDate.replace(' ', 'T')).getTime();
        const end = new Date(input.endDate.replace(' ', 'T')).getTime();
        expect(Math.abs(start - Date.now())).toBeLessThan(2 * 60 * 1000);
        expect(end - start).toBe(24 * 60 * 60 * 1000);
        expect(input.viewStartDate).toBe(input.startDate);
        expect(input.viewEndDate).toBe(input.endDate);
        expect(mockUpdateNotice).not.toHaveBeenCalled();
    });

    it('fechar a cópia não grava, e o Editar seguinte mantém as datas originais', async () => {
        render(<AppNoticesList />);
        fireEvent.click(await screen.findByTitle('Duplicar'));
        await screen.findByLabelText('Título *');
        fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
        fireEvent.click(screen.getByTitle('Editar'));

        expect(await screen.findByText('Editar Aviso')).toBeInTheDocument();
        expect(await screen.findByLabelText('Vigência Início *')).toHaveValue('2026-07-17T08:00');
        expect(mockCreateNotice).not.toHaveBeenCalled();
    });

    it.each(['Novo Aviso', 'Duplicar', 'Editar'])('%s: clicar fora não fecha o formulário', async (botao) => {
        render(<AppNoticesList />);
        fireEvent.click(await screen.findByTitle(botao));
        const titulo = await screen.findByLabelText('Título *');
        fireEvent.change(titulo, { target: { value: 'Digitado' } });

        fireEvent.click(screen.getByRole('dialog').firstElementChild!);
        expect(screen.getByLabelText('Título *')).toHaveValue('Digitado');

        fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('esconde o botão de quem não pode criar avisos', async () => {
        mockCan.create = false;
        render(<AppNoticesList />);
        await screen.findByText('Aviso 1');
        expect(screen.queryByTitle('Duplicar')).not.toBeInTheDocument();
    });
});

describe('AppNoticesList: filtro de status', () => {
    it('vai na consulta, e a lista mostra tudo o que ela devolve', async () => {
        render(<QueryClientProvider client={new QueryClient()}><AppNoticesList /></QueryClientProvider>);
        await screen.findByText('Aviso 1');
        fireEvent.click(screen.getByRole('combobox', { name: 'Status' }));
        fireEvent.click(await screen.findByRole('option', { name: 'Ativos' }));
        await waitFor(() => expect(mockListNotices).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'active' })));
        expect(await screen.findByText('Aviso 1')).toBeInTheDocument();
        expect(screen.getByText('1 aviso')).toBeInTheDocument();
    });
});

describe('AppNoticesList: carregar mais', () => {
    it('alcança os avisos depois do vigésimo', async () => {
        setTotal(31);
        render(<AppNoticesList />);
        await screen.findByText('Aviso 20');
        expect(screen.queryByText('Aviso 31')).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Carregar mais 11/ }));
        expect(await screen.findByText('Aviso 31')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Carregar mais/ })).not.toBeInTheDocument();
    });
});

describe('AppNoticesList: visualizações', () => {
    it('abrir o aviso pela faixa do topo atualiza o contador do cartão', async () => {
        render(
            <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
                <AppNoticeTicker />
                <AppNoticesList />
            </QueryClientProvider>
        );
        const contador = await screen.findByTitle('Visualizações');
        expect(contador).toHaveTextContent('0');

        // O mesmo título aparece na faixa (span) e no cartão (h3)
        fireEvent.click(await screen.findByText('Aviso 1', { selector: 'span' }));
        await waitFor(() => expect(contador).toHaveTextContent('8'));
    });

    it('rodapé do modal informa as escalas de MO Extra (só unidades do sistema do aviso)', async () => {
        render(
            <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
                <AppNoticeTicker />
            </QueryClientProvider>
        );
        fireEvent.click(await screen.findByText('Aviso 1', { selector: 'span' }));
        expect(await screen.findByText('Mão de obra extra')).toBeInTheDocument();
        expect(screen.getByText('Escala 1')).toBeInTheDocument();
        expect(screen.getByText('1 escala')).toBeInTheDocument();
        expect(screen.getByText('Bomba Centro')).toBeInTheDocument();
        expect(screen.getByAltText('Empreiteira X')).toHaveAttribute('src', 'https://img/x.png');
    });
});

describe('AppNoticesList: mensagem para o WhatsApp', () => {
    it('o botão do WhatsApp abre a prévia com o aviso e a MO Extra, e copia o texto', async () => {
        const writeText = jest.fn().mockResolvedValue(undefined);
        Object.assign(navigator, { clipboard: { writeText } });
        render(
            <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
                <AppNoticesList />
            </QueryClientProvider>
        );
        fireEvent.click(await screen.findByRole('button', { name: 'Mensagem para o WhatsApp' }));

        const preview = await screen.findByTestId('notice-whatsapp-preview');
        await waitFor(() => expect(preview).toHaveTextContent('Empreiteira X: 3 MO Extra'));
        expect(preview).toHaveTextContent('Aviso 1');
        expect(preview).toHaveTextContent('• Bomba Centro: 3');

        fireEvent.click(screen.getByRole('button', { name: 'Copiar mensagem' }));
        await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
        expect(writeText.mock.calls[0][0]).toContain('*Empreiteira X*: 3 MO Extra');
    });
});

describe('AppNoticesList: excluir aviso', () => {
    const openDialog = async () => {
        render(
            <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
                <AppNoticesList />
            </QueryClientProvider>
        );
        fireEvent.click((await screen.findAllByRole('button', { name: 'Excluir' }))[0]);
        return within(await screen.findByRole('dialog', { name: 'Excluir aviso' }));
    };

    it('mostra o título e só exclui depois de confirmar', async () => {
        mockDeleteNotice.mockResolvedValue(undefined);
        const modal = await openDialog();
        expect(modal.getByText('Aviso 1')).toBeInTheDocument();
        expect(mockDeleteNotice).not.toHaveBeenCalled();
        fireEvent.click(modal.getByRole('button', { name: 'Excluir' }));
        await waitFor(() => expect(mockDeleteNotice).toHaveBeenCalledWith(1));
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('na falha mantém a janela aberta', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        mockDeleteNotice.mockRejectedValue(new Error('sem rede'));
        const modal = await openDialog();
        fireEvent.click(modal.getByRole('button', { name: 'Excluir' }));
        await waitFor(() => expect(modal.getByRole('button', { name: 'Excluir' })).toBeEnabled());
        expect(screen.getByRole('dialog', { name: 'Excluir aviso' })).toBeInTheDocument();
    });
});

describe('AppNoticesList: cartão do aviso', () => {
    it('no celular os botões ficam abaixo do conteúdo, para não cobrir o título', async () => {
        render(<AppNoticesList />);
        const title = await screen.findByRole('heading', { name: 'Aviso 1' });
        const actions = screen.getByTitle('Duplicar').parentElement!;
        const row = actions.parentElement!;
        expect(row).toContainElement(title);
        expect(row).toHaveClass('flex-col', 'sm:flex-row');
        expect(title).not.toHaveClass('truncate');
    });

    it('o total de cada escala soma todas as empresas', async () => {
        const worker = (id: number, companyId: number, unitId: number, amount: number) => ({
            id, noticeId: 1, companyId, companyName: `Empresa ${companyId}`, unitId, workersExtraAmount: amount,
            workersPeriodId: 11, unitSystemParentId: 7, createdAt: '', updatedAt: '',
        });
        jest.spyOn(dataService, 'getNoticeWorkers').mockResolvedValue([worker(1, 5, 9, 2), worker(2, 6, 10, 3)] as never);
        jest.spyOn(dataService, 'getNoticeWorkersSummaryByNotices').mockResolvedValue([
            { noticeId: 1, companyId: 5, companyName: 'Empresa 5', total: 2 },
        ]);
        render(<AppNoticesList />);
        fireEvent.click(await screen.findByTitle(/ver por escala/));
        expect(await screen.findByRole('button', { name: /Escala 1/ })).toHaveTextContent(/5$/);
    });
});
