import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const mockData = {
    getOrderBudgets: jest.fn(), getOrderBudgetCompany: jest.fn(),
    submitOrderBudget: jest.fn(), resubmitOrderBudget: jest.fn(), cancelOrderBudget: jest.fn(), notifyOrderBudgetFinalChange: jest.fn(), deleteOrderBudget: jest.fn(), approveOrderBudget: jest.fn(),
};
let mockAllowed: string[] = [];
let mockOnline = true;
const mockToastError = jest.fn();
const mockSave = jest.fn();
jest.mock('../../services/dataService', () => ({ dataService: mockData }));
jest.mock('../../services/media/r2Service', () => ({ getMaxUploadBytes: () => null }));
jest.mock('../../utils/storedDocument', () => ({ saveStoredDocument: (d: unknown) => mockSave(d) }));
jest.mock('../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({
        canView: (route: string) =>
            (route === 'orders_budgets_approve_disapprove' && mockAllowed.includes('decide'))
            || (route === 'orders_budgets_send_to_approve' && mockAllowed.includes('submit')),
        canCreate: () => mockAllowed.includes('create'),
        canEdit: (route: string) => route === 'orders_budgets' && mockAllowed.includes('edit'),
        canDelete: () => mockAllowed.includes('delete'),
    }),
}));
jest.mock('../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isConnected: mockOnline }) }));
jest.mock('sonner', () => ({ toast: { error: (m: string) => mockToastError(m), success: jest.fn() } }));

import type { Order, User } from '../../types';
import { OrderBudgetsSection } from './OrderBudgetsSection';

const values = (services: number, materials = 0) => ({ services, materials, vehicles: 0 });
const budget = (extra: Record<string, unknown> = {}) => ({
    id: '4', orderId: '9', companyId: '3', companyDescription: 'Empresa X', description: 'Reforma da bomba', number: '154',
    budgetDate: '2026-12-17', expiresAt: null, notes: '', status: 'draft', initial: values(7000, 3000), final: null,
    decisionComments: '', documents: [], ...extra,
});
const approved = { status: 'approved', final: values(6000, 2500), finalSource: 'new', decisionComments: 'desconto negociado', submittedBy: 'Ana', decidedBy: 'Bia' };
/** Empresa segundo o banco (equipe e, sem equipe, cadastro do usuário). */
/** Prestadora da OS: a empresa do orçamento. */
const companyIs = (company: { id: string; name: string } | null) => mockData.getOrderBudgetCompany.mockResolvedValue(company);
const open = (user: Partial<User> = {}) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const ui = () => (
        <QueryClientProvider client={client}>
            <OrderBudgetsSection order={{ id: '9', contractId: '7' } as Order} currentUser={{ id: '1', ...user } as User} />
        </QueryClientProvider>
    );
    const view = render(ui());
    return { setOnline: (online: boolean) => { mockOnline = online; view.rerender(ui()); } };
};
const button = (name: string) => screen.queryByRole('button', { name });
const text = (element: HTMLElement) => element.textContent!.replace(/\s/g, ' ');

beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => { });
    mockAllowed = ['create', 'edit', 'delete', 'submit'];
    mockOnline = true;
    mockData.getOrderBudgets.mockResolvedValue([budget()]);
    companyIs({ id: '3', name: 'Empresa X' });
    mockData.submitOrderBudget.mockResolvedValue(undefined);
    mockData.deleteOrderBudget.mockResolvedValue(undefined);
});

describe('consulta', () => {
    it('sem internet avisa e não consulta', () => {
        mockOnline = false;
        open();
        expect(screen.getByText('Os orçamentos exigem conexão com a internet.')).toBeInTheDocument();
        expect(mockData.getOrderBudgets).not.toHaveBeenCalled();
    });

    it('lista vazia', async () => {
        mockData.getOrderBudgets.mockResolvedValue([]);
        open();
        expect(await screen.findByText('Nenhum orçamento nesta OS.')).toBeInTheDocument();
    });

    it('erro permite tentar de novo', async () => {
        mockData.getOrderBudgets.mockRejectedValueOnce(new Error('rede'));
        open();
        fireEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
        expect(await screen.findByText('Reforma da bomba')).toBeInTheDocument();
    });

    it('resumo mostra só os em análise, sem o total dos aprovados', async () => {
        mockData.getOrderBudgets.mockResolvedValue([
            budget({ id: '1', ...approved }), budget({ id: '2', status: 'waiting', initial: values(2300) }), budget({ id: '3' }),
        ]);
        open();
        const summary = text(await screen.findByTestId('budgets-summary'));
        expect(summary).toContain('1 orçamento · R$ 2.300,00');
        expect(summary).not.toContain('Aprovados');
    });

    it('sem orçamento em análise não há resumo', async () => {
        mockData.getOrderBudgets.mockResolvedValue([budget(approved)]);
        open();
        await screen.findByRole('listitem');
        expect(screen.queryByTestId('budgets-summary')).toBeNull();
    });

    it('aprovado mostra final, diferença, justificativa e quem decidiu', async () => {
        mockData.getOrderBudgets.mockResolvedValue([budget(approved)]);
        open();
        const card = text(await screen.findByRole('listitem'));
        expect(card).toContain('10.000,00');
        expect(card).toContain('8.500,00');
        expect(card).toContain('-1.500,00(-15,0%)');
        expect(card).toContain('Justificativa: desconto negociado');
        expect(card).toContain('Bia');
        expect(card).toContain('Aprovado com novo orçamento');
        expect(card).not.toContain('Empresa X');
        expect(card).not.toContain('Enviado por');
        expect(card).toContain('nº 154 · 17/12/2026');
    });

    it('em análise não tem valor final; rejeitado mostra o motivo', async () => {
        mockData.getOrderBudgets.mockResolvedValue([
            budget({ id: '1', status: 'waiting' }), budget({ id: '2', status: 'rejected', decisionComments: 'caro' }),
        ]);
        open();
        const [waiting, rejected] = await screen.findAllByRole('listitem');
        expect(within(waiting).getAllByText('—').length).toBeGreaterThan(0);
        expect(text(rejected)).toContain('Motivo: caro');
    });

    it('linha Documentos baixa o inicial e o do novo orçamento', async () => {
        const doc = (id: string, name: string, stage: string) =>
            ({ id, title: name, filePath: 'p', fileName: `${id}.pdf`, originalFileName: name, fileSizeBytes: 10, stage });
        const initial = doc('1', 'antigo.pdf', 'initial');
        const final = doc('2', 'novo.pdf', 'final');
        mockData.getOrderBudgets.mockResolvedValue([budget({ ...approved, documents: [initial, final] })]);
        open();
        const row = await screen.findByText('Documentos');
        const [inInitial, inFinal] = [row.nextElementSibling!, row.nextElementSibling!.nextElementSibling!] as HTMLElement[];
        fireEvent.click(within(inInitial).getByRole('button', { name: 'Baixar antigo.pdf' }));
        fireEvent.click(within(inFinal).getByRole('button', { name: 'Baixar novo.pdf' }));
        expect(mockSave.mock.calls).toEqual([[initial], [final]]);
    });

    it('aprovado o orçamento inicial: a coluna Final baixa o mesmo documento; em análise fica sem', async () => {
        const initial = { id: '1', title: 'a', filePath: 'p', fileName: '1.pdf', originalFileName: 'antigo.pdf', fileSizeBytes: 10, stage: 'initial' };
        mockData.getOrderBudgets.mockResolvedValue([
            budget({ id: '1', ...approved, finalSource: 'initial', documents: [initial] }),
            budget({ id: '2', status: 'waiting', documents: [initial] }),
        ]);
        mockAllowed = ['create', 'edit', 'delete'];
        open();
        const [rowApproved, rowWaiting] = await screen.findAllByText('Documentos');
        const finalOf = (row: HTMLElement) => row.nextElementSibling!.nextElementSibling as HTMLElement;
        expect(within(finalOf(rowApproved)).getByRole('button', { name: 'Baixar antigo.pdf' })).toBeInTheDocument();
        expect(finalOf(rowWaiting)).toHaveTextContent('—');
    });

    it('em análise, quem pode enviar inclui o orçamento final pelo "+" e depois edita', async () => {
        const proposed = { id: '9', title: 'n', filePath: 'p', fileName: '9.pdf', originalFileName: 'novo.pdf', fileSizeBytes: 10, stage: 'final' };
        mockData.getOrderBudgets.mockResolvedValue([
            budget({ id: '1', status: 'waiting' }),
            budget({ id: '2', status: 'waiting', final: values(5000), documents: [proposed] }),
        ]);
        mockAllowed = ['submit'];
        open();
        const [rowEmpty, rowProposed] = await screen.findAllByText('Documentos');
        const finalOf = (row: HTMLElement) => row.nextElementSibling!.nextElementSibling as HTMLElement;
        expect(within(finalOf(rowProposed)).getByRole('button', { name: 'Baixar novo.pdf' })).toBeInTheDocument();
        expect(within(finalOf(rowProposed)).getByRole('button', { name: 'Editar orçamento final' })).toBeInTheDocument();
        expect(within(finalOf(rowProposed)).getByRole('button', { name: 'Editar orçamento final' })).toHaveTextContent('Editar');
        const create = within(finalOf(rowEmpty)).getByRole('button', { name: 'Novo orçamento final' });
        expect(create).toHaveTextContent('Novo');
        fireEvent.click(create);
        expect(await screen.findByText('Orçamento final')).toBeInTheDocument();
    });

    it('Notificar alterações aparece em análise para quem pode enviar e avisa os gestores', async () => {
        mockData.notifyOrderBudgetFinalChange.mockResolvedValue(2);
        mockData.getOrderBudgets.mockResolvedValue([budget({ status: 'waiting' })]);
        mockAllowed = ['submit'];
        open();
        fireEvent.click(await screen.findByRole('button', { name: 'Notificar alterações' }));
        await waitFor(() => expect(mockData.notifyOrderBudgetFinalChange).toHaveBeenCalledWith('4'));
    });

    it('Notificar alterações ocupa a linha inteira no cartão estreito e a quarta coluna no largo', async () => {
        mockData.getOrderBudgets.mockResolvedValue([budget({ status: 'waiting' })]);
        mockAllowed = ['submit'];
        open();
        const cell = (await screen.findByRole('button', { name: 'Notificar alterações' })).parentElement!;
        // No celular a quarta coluna é mais estreita que o botão, e a caixa da tabela corta o que sobra.
        expect(cell).toHaveClass('col-span-4', '@3xl:col-span-1');
        expect(cell.closest('.\\@container')).not.toBeNull();
    });

    it('Notificar alterações fica destacado com alteração do final ainda não avisada', async () => {
        mockData.getOrderBudgets.mockResolvedValue([
            budget({ id: '1', status: 'waiting', finalProposedAt: '2026-12-22T10:00:00', finalNotifiedAt: '2026-12-22T09:00:00' }),
            budget({ id: '2', status: 'waiting', finalProposedAt: '2026-12-22T10:00:00', finalNotifiedAt: '2026-12-22T11:00:00' }),
        ]);
        mockAllowed = ['submit'];
        open();
        const [pending, notified] = await screen.findAllByRole('button', { name: 'Notificar alterações' });
        expect(pending.className).not.toEqual(notified.className);
    });

    it('sem a permissão de enviar, ou fora da análise, não há Notificar alterações', async () => {
        mockData.getOrderBudgets.mockResolvedValue([budget({ status: 'waiting' }), budget({ id: '2', status: 'draft' })]);
        mockAllowed = ['create', 'edit', 'delete', 'decide'];
        open();
        await screen.findAllByText('Documentos');
        expect(screen.queryByRole('button', { name: 'Notificar alterações' })).toBeNull();
    });

    it('sem a permissão de enviar não há "+"', async () => {
        mockData.getOrderBudgets.mockResolvedValue([budget({ status: 'waiting' })]);
        mockAllowed = ['create', 'edit', 'delete', 'decide'];
        open();
        await screen.findByText('Documentos');
        expect(screen.queryByRole('button', { name: 'Novo orçamento final' })).toBeNull();
    });

});

describe('quem pode o quê', () => {
    it('rascunho tem editar, excluir e enviar, mas não decidir', async () => {
        mockAllowed = ['create', 'edit', 'delete', 'submit', 'decide'];
        open();
        await screen.findByRole('button', { name: 'Editar' });
        for (const name of ['Novo orçamento', 'Editar', 'Excluir', 'Enviar para análise']) expect(button(name)).toBeInTheDocument();
        expect(button('Aprovar')).toBeNull();
    });

    it.each([
        ['edit', 'Editar'], ['submit', 'Enviar para análise'], ['delete', 'Excluir'],
    ])('permissão %s libera só o botão %s', async (permission, label) => {
        mockAllowed = [permission];
        open();
        await screen.findByRole('button', { name: label });
        for (const name of ['Editar', 'Enviar para análise', 'Excluir'].filter(n => n !== label)) expect(button(name)).toBeNull();
    });

    it('cada permissão libera só a sua ação', async () => {
        mockAllowed = ['delete'];
        open();
        await screen.findByRole('button', { name: 'Excluir' });
        for (const name of ['Novo orçamento', 'Editar', 'Enviar para análise']) expect(button(name)).toBeNull();
    });

    it('rascunho de outra empresa também é editável por quem tem a permissão', async () => {
        companyIs({ id: '8', name: 'Empresa Z' });
        open({ companyId: '1' });
        await screen.findByText('Reforma da bomba');
        for (const name of ['Editar', 'Excluir', 'Enviar para análise']) expect(button(name)).toBeInTheDocument();
    });

    it('OS sem empresa responsável não recebe orçamento', async () => {
        companyIs(null);
        open({ companyId: '3' });
        expect(await screen.findByText('A OS ainda não tem empresa responsável.')).toBeInTheDocument();
        expect(mockData.getOrderBudgetCompany).toHaveBeenCalledWith('9');
        expect(button('Novo orçamento')).toBeDisabled();
    });

    it.each([[true], [false]])('permissão orders_budgets_approve_disapprove libera aprovar e rejeitar: %s', async (allowed) => {
        mockAllowed = allowed ? ['decide'] : ['create', 'edit', 'delete'];
        mockData.getOrderBudgets.mockResolvedValue([budget({ status: 'waiting' })]);
        open();
        await screen.findByText('Reforma da bomba');
        for (const name of ['Aprovar', 'Rejeitar']) {
            if (allowed) expect(button(name)).toBeInTheDocument();
            else expect(button(name)).toBeNull();
        }
    });

    it('decidido não tem ação nenhuma', async () => {
        mockAllowed = ['create', 'edit', 'delete', 'decide'];
        mockData.getOrderBudgets.mockResolvedValue([budget({ id: '1', status: 'waiting' }), budget({ id: '2', ...approved })]);
        open();
        await screen.findAllByText('Reforma da bomba');
        expect(screen.getAllByRole('button', { name: 'Aprovar' })).toHaveLength(1);
        expect(button('Editar')).toBeNull();
    });
});

describe('rejeitado', () => {
    const rejected = { status: 'rejected', decisionComments: 'caro', decidedAt: '2026-12-30T08:00:00', decidedBy: 'Bia' };
    const edited = { ...rejected, final: values(5000), finalProposedAt: '2026-12-30T09:00:00' };

    it('antes da edição tem Editar e Cancelar orçamento, sem reenviar', async () => {
        mockAllowed = ['create', 'edit', 'delete', 'submit', 'decide'];
        mockData.getOrderBudgets.mockResolvedValue([budget(rejected)]);
        open();
        const card = await screen.findByRole('listitem');
        const buttons = within(card).getAllByRole('button');
        expect(buttons).toHaveLength(2);
        expect(buttons[0]).toHaveTextContent('Editar');
        expect(buttons[1]).toHaveTextContent('Cancelar orçamento');
        fireEvent.click(buttons[0]);
        expect(await screen.findByText('Orçamento final')).toBeInTheDocument();
    });

    it('final proposto antes da rejeição não libera o reenvio', async () => {
        mockData.getOrderBudgets.mockResolvedValue([budget({ ...edited, finalProposedAt: '2026-12-30T07:00:00' })]);
        open();
        await screen.findByRole('button', { name: 'Editar orçamento final' });
        expect(button('Reenviar para Análise')).toBeNull();
    });

    it('depois da edição, Editar continua visível junto com Reenviar para Análise', async () => {
        mockData.getOrderBudgets.mockResolvedValue([budget(edited)]);
        open();
        expect(await screen.findByRole('button', { name: 'Reenviar para Análise' })).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Editar orçamento final' }));
        expect(await screen.findByText('Orçamento final')).toBeInTheDocument();
    });

    it('depois da edição reenvia com confirmação e recarrega', async () => {
        mockData.resubmitOrderBudget.mockResolvedValue(undefined);
        mockData.getOrderBudgets.mockResolvedValue([budget(edited)]);
        open();
        fireEvent.click(await screen.findByRole('button', { name: 'Reenviar para Análise' }));
        expect(mockData.resubmitOrderBudget).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Confirmar reenvio' }));
        await waitFor(() => expect(mockData.getOrderBudgets).toHaveBeenCalledTimes(2));
        expect(mockData.resubmitOrderBudget).toHaveBeenCalledWith('4');
        expect(mockData.submitOrderBudget).not.toHaveBeenCalled();
    });

    it('cancelar pede confirmação, leva a observação e recarrega', async () => {
        mockAllowed = ['decide'];
        mockData.cancelOrderBudget.mockResolvedValue(undefined);
        mockData.getOrderBudgets.mockResolvedValue([budget(edited)]);
        open();
        fireEvent.click(await screen.findByRole('button', { name: 'Cancelar orçamento' }));
        const dialog = await screen.findByTestId('cancel-budget');
        expect(dialog).toHaveTextContent('não poderá mais ser alterado nem reenviado para análise');
        expect(mockData.cancelOrderBudget).not.toHaveBeenCalled();
        fireEvent.change(screen.getByLabelText(/Observação/), { target: { value: 'sem acordo' } });
        // O do cartão e o da confirmação têm o mesmo nome; o da confirmação vem depois.
        fireEvent.click(screen.getAllByRole('button', { name: 'Cancelar orçamento' }).at(-1)!);
        await waitFor(() => expect(mockData.getOrderBudgets).toHaveBeenCalledTimes(2));
        expect(mockData.cancelOrderBudget).toHaveBeenCalledWith('4', 'sem acordo');
    });

    it('Voltar fecha a confirmação sem cancelar', async () => {
        mockAllowed = ['decide'];
        mockData.getOrderBudgets.mockResolvedValue([budget(rejected)]);
        open();
        fireEvent.click(await screen.findByRole('button', { name: 'Cancelar orçamento' }));
        fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
        await waitFor(() => expect(screen.queryByTestId('cancel-budget')).toBeNull());
        expect(mockData.cancelOrderBudget).not.toHaveBeenCalled();
    });

    it('cancelado não tem ação e mostra quem cancelou e o motivo da rejeição', async () => {
        mockAllowed = ['create', 'edit', 'delete', 'submit', 'decide'];
        mockData.getOrderBudgets.mockResolvedValue([budget({
            ...edited, status: 'cancelled', cancelledAt: '2026-12-30T10:00:00', cancelledBy: 'Ana', cancelComments: 'sem acordo',
        })]);
        open();
        const card = await screen.findByRole('listitem');
        expect(within(card).queryAllByRole('button')).toHaveLength(0);
        for (const part of ['Cancelado', 'Observação: sem acordo', 'Por Ana em 30/12/2026', 'Rejeição anterior', 'Motivo: caro']) {
            expect(text(card)).toContain(part);
        }
    });

    it.each([
        ['quem aprova e rejeita só cancela', ['decide'], ['Cancelar orçamento']],
        ['quem envia edita e reenvia, mas não cancela', ['submit'], ['Editar orçamento final', 'Reenviar para Análise']],
        ['sem nenhuma das duas não há ação', ['create', 'edit', 'delete'], []],
    ])('%s', async (_case, allowed, names) => {
        mockAllowed = allowed;
        mockData.getOrderBudgets.mockResolvedValue([budget(edited)]);
        open();
        const card = await screen.findByRole('listitem');
        expect(within(card).queryAllByRole('button')).toHaveLength(names.length);
        for (const name of names) expect(within(card).getByRole('button', { name })).toBeInTheDocument();
    });

    it('reenviado: mostra o motivo como rejeição anterior', async () => {
        mockData.getOrderBudgets.mockResolvedValue([budget({ ...edited, status: 'waiting' })]);
        open();
        const card = text(await screen.findByRole('listitem'));
        expect(card).toContain('Em análise');
        expect(card).toContain('Rejeição anterior');
        expect(card).toContain('Motivo: caro');
    });
});

describe('ações', () => {
    it('enviar pede confirmação e recarrega', async () => {
        open();
        fireEvent.click(await screen.findByRole('button', { name: 'Enviar para análise' }));
        expect(screen.getByText('Depois do envio, os valores e os documentos não podem mais ser alterados.')).toBeInTheDocument();
        expect(mockData.submitOrderBudget).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Confirmar envio' }));
        await waitFor(() => expect(mockData.getOrderBudgets).toHaveBeenCalledTimes(2));
        expect(mockData.submitOrderBudget).toHaveBeenCalledWith('4');
    });

    it('erro no envio aparece e a lista é recarregada', async () => {
        mockData.submitOrderBudget.mockRejectedValue({ message: 'Informe ao menos um valor.' });
        open();
        fireEvent.click(await screen.findByRole('button', { name: 'Enviar para análise' }));
        fireEvent.click(screen.getByRole('button', { name: 'Confirmar envio' }));
        await waitFor(() => expect(mockToastError).toHaveBeenCalledWith('Informe ao menos um valor.'));
        await waitFor(() => expect(mockData.getOrderBudgets).toHaveBeenCalledTimes(2));
    });

    it('excluir confirma antes', async () => {
        open();
        fireEvent.click(await screen.findByRole('button', { name: 'Excluir' }));
        expect(mockData.deleteOrderBudget).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'EXCLUIR' }));
        await waitFor(() => expect(mockData.deleteOrderBudget).toHaveBeenCalledWith('4'));
    });

    it('abre o formulário com a empresa da OS e a decisão', async () => {
        mockData.getOrderBudgets.mockResolvedValue([budget({ status: 'waiting' })]);
        companyIs({ id: '8', name: 'Empresa Y' });
        mockAllowed = ['create', 'decide'];
        open({ companyName: 'Outra' });
        await waitFor(() => expect(button('Novo orçamento')).toBeEnabled());
        fireEvent.click(button('Novo orçamento')!);
        expect(await screen.findByText('Empresa Y')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
        fireEvent.click(screen.getByRole('button', { name: 'Rejeitar' }));
        expect(screen.getByLabelText(/Motivo/)).toBeInTheDocument();
    });

    it('queda de conexão não perde o formulário preenchido', async () => {
        const { setOnline } = open();
        await waitFor(() => expect(button('Novo orçamento')).toBeEnabled());
        fireEvent.click(button('Novo orçamento')!);
        fireEvent.change(screen.getByLabelText(/Descrição/), { target: { value: 'Digitado' } });
        setOnline(false);
        expect(screen.getByText('Os orçamentos exigem conexão com a internet.')).toBeInTheDocument();
        setOnline(true);
        expect(screen.getByLabelText(/Descrição/)).toHaveValue('Digitado');
    });
});
