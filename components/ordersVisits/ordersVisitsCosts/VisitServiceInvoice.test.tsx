import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../../../services/core/queryClient';
import { UiVersionProvider } from '../../../contexts/UiVersionContext';
import { dataService } from '../../../services/dataService';
import { toast } from 'sonner';
import { OrderVisitServicesList } from '../../../views/OrderVisit/OrderVisitService/OrderVisitServicesList';
import type { ServiceInvoice } from '../../../types';

jest.mock('../../../services/dataService', () => ({
    dataService: {
        getOrderVisitServices: jest.fn(), getCurrentUser: jest.fn(), updateOrderVisitService: jest.fn(), removeServiceFromOrderVisit: jest.fn(),
        getVisitServiceInvoiceLinks: jest.fn(), getServiceInvoices: jest.fn(), linkServiceInvoice: jest.fn(), unlinkServiceInvoice: jest.fn(),
    },
}));
jest.mock('../../../contexts/AuthContext', () => ({ useOptionalAuth: () => null, useAuth: () => ({ currentUser: { id: '1' } }) }));
let mockKeys = ['orders_visits_costs', 'services_invoices'];
jest.mock('../../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: (k: string) => mockKeys.includes(k) }) }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn(), warning: jest.fn() } }));
jest.setTimeout(60000);

const svc = dataService as unknown as Record<string, jest.Mock>;
const service = (over = {}) => ({ id: '4', serviceId: '50', amount: 7.7, valueUnit: 47.49, discount: 0.9, valueTotal: 329.1, serviceDescription: 'Auxiliar mecânica', comments: '', ...over });
const nf = (over: Partial<ServiceInvoice> = {}): ServiceInvoice => ({
    id: '154', providerCompanyId: '7', supplierId: '2', supplierName: 'Prestador X', number: '154', issuedAt: '2026-12-10', description: 'Mecânica',
    amount: 5000, used: 0, balance: 5000, status: 'finalized', ...over,
});
const link = { id: '1', ovsId: '4', invoiceId: '154', invoiceNumber: '154', supplierName: 'Prestador X' };

const renderList = (props: Record<string, unknown> = {}) => render(
    <QueryClientProvider client={createQueryClient()}><UiVersionProvider>
        <OrderVisitServicesList visitId="9" contractId="7" providerCompanyId="7" {...props} />
    </UiVersionProvider></QueryClientProvider>,
);
const card = async () => (await screen.findByText('Auxiliar mecânica')).closest('li') as HTMLElement;
const openPicker = async () => userEvent.click(await screen.findByRole('button', { name: 'Associar NF a Auxiliar mecânica' }));
const choose = async (name: RegExp) => {
    await openPicker();
    await userEvent.click(await screen.findByRole('combobox', { name: /NF de serviço/i }));
    await userEvent.click(await screen.findByRole('option', { name }));
};

beforeEach(() => {
    jest.clearAllMocks();
    mockKeys = ['orders_visits_costs', 'services_invoices'];
    svc.getCurrentUser.mockResolvedValue({ id: '1' });
    svc.getOrderVisitServices.mockResolvedValue([service()]);
    svc.getVisitServiceInvoiceLinks.mockResolvedValue([]);
    svc.getServiceInvoices.mockResolvedValue([nf(), nf({ id: '200', number: '200', balance: 100 }), nf({ id: '300', number: '300', providerCompanyId: '8' }), nf({ id: '400', number: '400', status: 'draft' })]);
    svc.linkServiceInvoice.mockResolvedValue(undefined);
    svc.unlinkServiceInvoice.mockResolvedValue(undefined);
    svc.updateOrderVisitService.mockResolvedValue(undefined);
});

describe('NF de serviço no serviço da visita', () => {
    it('sem a permissão: nada de NF, e não consulta', async () => {
        mockKeys = ['orders_visits_costs'];
        renderList();
        await card();
        expect(screen.queryByText(/NF de serviço/i)).not.toBeInTheDocument();
        expect(svc.getVisitServiceInvoiceLinks).not.toHaveBeenCalled();
    });

    it('o campo de observações deu lugar à NF', async () => {
        renderList();
        await card();
        expect(screen.queryByLabelText(/Observações/)).not.toBeInTheDocument();
        expect(screen.queryByRole('combobox', { name: /NF de serviço/i })).not.toBeInTheDocument();
        await openPicker();
        expect(await screen.findByRole('combobox', { name: /NF de serviço/i })).toBeInTheDocument();
    });

    it('observação antiga aparece só para leitura, mesmo sem a permissão', async () => {
        mockKeys = [];
        svc.getOrderVisitServices.mockResolvedValue([service({ comments: 'NF 1 - ACME' })]);
        renderList();
        const item = await card();
        expect(within(item).getByText('NF 1 - ACME')).toBeInTheDocument();
        expect(within(item).queryByRole('textbox', { name: /observa/i })).not.toBeInTheDocument();
    });

    it('escolher a NF associa sem pedir valor e sem mexer no serviço', async () => {
        renderList();
        await choose(/^NF 154/);
        await waitFor(() => expect(svc.linkServiceInvoice).toHaveBeenCalledWith('4', '154'));
        expect(svc.updateOrderVisitService).not.toHaveBeenCalled();
    });

    it('só NFs finalizadas da prestadora da OS e com saldo para o serviço', async () => {
        renderList();
        await openPicker();
        await userEvent.click(await screen.findByRole('combobox', { name: /NF de serviço/i }));
        expect(await screen.findByRole('option', { name: /^NF 154 · Prestador X · saldo R\$\s5\.000,00$/ })).toBeInTheDocument();
        expect(screen.queryByRole('option', { name: /^NF 200/ })).not.toBeInTheDocument();
        expect(screen.queryByRole('option', { name: /^NF 300/ })).not.toBeInTheDocument();
        expect(screen.queryByRole('option', { name: /^NF 400/ })).not.toBeInTheDocument();
    });

    it('trocar: a NF atual conta o que este serviço já abate', async () => {
        svc.getVisitServiceInvoiceLinks.mockResolvedValue([{ ...link, invoiceId: '200', invoiceNumber: '200' }]);
        svc.getServiceInvoices.mockResolvedValue([nf({ id: '200', number: '200', balance: 0 })]);
        renderList();
        await userEvent.click(await screen.findByRole('button', { name: 'Trocar NF 200' }));
        await userEvent.click(await screen.findByRole('combobox', { name: /NF de serviço/i }));
        expect(await screen.findByRole('option', { name: /^NF 200 · Prestador X · saldo R\$\s365,67$/ })).toBeInTheDocument();
    });

    it('nenhuma NF com saldo: explica', async () => {
        svc.getServiceInvoices.mockResolvedValue([nf({ balance: 100 })]);
        renderList();
        await openPicker();
        expect(await screen.findByText(/^Nenhuma NF da prestadora desta OS com saldo para R\$\s365,67\.$/)).toBeInTheDocument();
    });

    it('associada: mostra o abatido, que acompanha a quantidade', async () => {
        svc.getVisitServiceInvoiceLinks.mockResolvedValue([link]);
        renderList();
        const item = await card();
        expect(await within(item).findByText('NF 154 · Prestador X')).toBeInTheDocument();
        expect(within(item).getByTestId('service-invoice-amount')).toHaveTextContent(/Abatido R\$\s365,67/);
        const qty = within(item).getByLabelText('Quantidade');
        await userEvent.clear(qty);
        await userEvent.type(qty, '8');
        expect(within(item).getByTestId('service-invoice-amount')).toHaveTextContent(/Abatido R\$\s379,92/);
    });

    it('recusa do banco ao associar: mostra a mensagem e recarrega as NFs', async () => {
        svc.linkServiceInvoice.mockRejectedValue(new Error('Saldo insuficiente na NF. Disponível: R$ 100,00'));
        renderList();
        await choose(/^NF 154/);
        await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Saldo insuficiente na NF. Disponível: R$ 100,00'));
        await waitFor(() => expect(svc.getServiceInvoices).toHaveBeenCalledTimes(2));
    });

    it('aumento recusado pelo banco: mostra o motivo e recarrega os valores', async () => {
        svc.updateOrderVisitService.mockRejectedValue({ code: 'P0001', message: 'A NF associada a este serviço não tem saldo para este valor.' });
        renderList();
        const qty = within(await card()).getByLabelText('Quantidade');
        await userEvent.clear(qty);
        await userEvent.type(qty, '80');
        await userEvent.tab();
        await waitFor(() => expect(toast.error).toHaveBeenCalledWith('A NF associada a este serviço não tem saldo para este valor.'));
        await waitFor(() => expect(svc.getOrderVisitServices).toHaveBeenCalledTimes(2));
    });

    it('remover pede confirmação', async () => {
        svc.getVisitServiceInvoiceLinks.mockResolvedValue([link]);
        renderList();
        await userEvent.click(await screen.findByRole('button', { name: 'Remover NF 154' }));
        expect(svc.unlinkServiceInvoice).not.toHaveBeenCalled();
        await userEvent.click(await screen.findByRole('button', { name: 'Remover' }));
        await waitFor(() => expect(svc.unlinkServiceInvoice).toHaveBeenCalledWith('4'));
    });

    it('custos aprovados: NF visível, sem trocar nem remover', async () => {
        svc.getVisitServiceInvoiceLinks.mockResolvedValue([link]);
        renderList({ costsApproved: true });
        expect(await screen.findByText('NF 154 · Prestador X')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Remover NF|Trocar NF/ })).not.toBeInTheDocument();
    });

    it('sem internet: avisa e não consulta', async () => {
        renderList({ isOnline: false });
        expect(await screen.findByText('Associar NF exige conexão.')).toBeInTheDocument();
        expect(svc.getVisitServiceInvoiceLinks).not.toHaveBeenCalled();
    });

    it('visita iniciada sem internet (id provisório): não consulta e não mostra erro', async () => {
        renderList({ visitId: 'tmp:abc' });
        await card();
        expect(svc.getVisitServiceInvoiceLinks).not.toHaveBeenCalled();
        expect(screen.queryByText('Não foi possível carregar as NFs de serviço.')).not.toBeInTheDocument();
    });

    it('sem internet e sem permissão de associar: não afirma que não há NF', async () => {
        mockKeys = ['services_invoices'];
        renderList({ isOnline: false });
        await card();
        expect(screen.queryByText('Sem NF associada.')).not.toBeInTheDocument();
        expect(screen.getByText('NF de serviço disponível só com conexão.')).toBeInTheDocument();
    });

    it('enquanto as NFs da visita carregam, não oferece escolher', async () => {
        svc.getVisitServiceInvoiceLinks.mockReturnValue(new Promise(() => undefined));
        renderList();
        await card();
        await new Promise(resolve => setTimeout(resolve, 50));
        expect(screen.queryByRole('button', { name: /^Associar NF/ })).not.toBeInTheDocument();
    });

    it('prestadora sem NF finalizada: avisa uma vez só e não oferece associar', async () => {
        svc.getOrderVisitServices.mockResolvedValue([service(), service({ id: '5' })]);
        svc.getServiceInvoices.mockResolvedValue([nf({ providerCompanyId: '8' })]);
        renderList();
        expect(await screen.findAllByText(/^Nenhuma NF finalizada da prestadora desta OS/)).toHaveLength(1);
        expect(screen.queryByRole('button', { name: /^Associar NF/ })).not.toBeInTheDocument();
    });

    it('serviço ainda não sincronizado: sem associar', async () => {
        svc.getOrderVisitServices.mockResolvedValue([service({ id: 'tmp:abc' })]);
        renderList();
        await card();
        await waitFor(() => expect(svc.getVisitServiceInvoiceLinks).toHaveBeenCalled());
        expect(screen.queryByRole('button', { name: /^Associar NF/ })).not.toBeInTheDocument();
    });

    it('falha ao carregar as NFs não impede a lista', async () => {
        svc.getVisitServiceInvoiceLinks.mockRejectedValue(new Error('x'));
        renderList();
        expect(await card()).toBeInTheDocument();
        expect(await screen.findByText('Não foi possível carregar as NFs de serviço.')).toBeInTheDocument();
    });
});
