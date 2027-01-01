import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../../services/core/queryClient';
import { UiVersionProvider } from '../../contexts/UiVersionContext';
import { Sidebar } from '../../components/shell/Sidebar';
import { BottomNav } from '../../components/shell/BottomNav';
import { dataService } from '../../services/dataService';
import { toast } from 'sonner';
import { ServicesInvoicesScreen } from './ServicesInvoicesScreen';
import type { ServiceInvoice } from '../../types';

jest.mock('../../services/dataService', () => ({
    dataService: {
        getServiceInvoices: jest.fn(), getServiceInvoiceUses: jest.fn(), saveServiceInvoice: jest.fn(), finalizeServiceInvoice: jest.fn(),
        cancelServiceInvoice: jest.fn(), uploadServiceInvoiceFile: jest.fn(), getSuppliers: jest.fn(), saveSupplier: jest.fn(), getMyPurchaseFlow: jest.fn(), getMaterialProviderCompanies: jest.fn(),
    },
}));
let mockAllowed = true;
const mockCan = (k: string) => k !== 'services_invoices' || mockAllowed;
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: mockCan, canCreate: mockCan, canEdit: mockCan, canDelete: mockCan, canSearch: () => true }) }));
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { id: '1', companyId: '7' } }), useOptionalAuth: () => undefined }));
jest.mock('../../components/shell/useBottomNavHeight', () => ({ useBottomNavHeight: () => undefined }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
jest.setTimeout(60000);

const svc = dataService as unknown as Record<string, jest.Mock>;
const nf = (over: Partial<ServiceInvoice> = {}): ServiceInvoice => ({
    id: '1', providerCompanyId: '7', supplierId: '2', supplierName: 'Mecânica Norte', number: '154', issuedAt: '2026-12-10', description: 'Rebobinamento',
    amount: 5000, used: 365.67, balance: 4634.33, status: 'finalized', filePath: 'materials/invoices/7/services/a.pdf', fileName: 'a.pdf', ...over,
});
const wrap = (node: React.ReactNode) => render(<QueryClientProvider client={createQueryClient()}><UiVersionProvider>{node}</UiVersionProvider></QueryClientProvider>);
const open = async (invoice: ServiceInvoice) => {
    svc.getServiceInvoices.mockResolvedValue([invoice]);
    wrap(<ServicesInvoicesScreen />);
    await userEvent.click(await screen.findByRole('button', { name: /^NF 154/ }));
};

beforeEach(() => {
    jest.clearAllMocks();
    mockAllowed = true;
    localStorage.setItem('siges.nfs-servico.month', '2026-12');
    svc.getMyPurchaseFlow.mockResolvedValue('approval');
    svc.getServiceInvoices.mockResolvedValue([nf()]);
    svc.getServiceInvoiceUses.mockResolvedValue([]);
    svc.getMaterialProviderCompanies.mockResolvedValue([{ id: '7', name: 'Dmae' }, { id: '8', name: 'Terceirizada', logoUrl: 'https://h.test/logo.png' }]);
    svc.getSuppliers.mockResolvedValue([
        { id: '1', name: 'Aço Sul', supplierType: 'supplier', isAvailable: true },
        { id: '2', name: 'Mecânica Norte', supplierType: 'service', isAvailable: true },
        { id: '3', name: 'Elétrica Leste', supplierType: 'both', isAvailable: true },
    ]);
    svc.saveServiceInvoice.mockResolvedValue('41');
    svc.uploadServiceInvoiceFile.mockResolvedValue('materials/invoices/7/services/1_nf.pdf');
    svc.finalizeServiceInvoice.mockResolvedValue(undefined);
    svc.cancelServiceInvoice.mockResolvedValue(undefined);
});

describe('menus', () => {
    const sidebar = (onNavigate = jest.fn()) => {
        wrap(<Sidebar onManagementSelect={jest.fn()} onNavigate={onNavigate} activeTab="dashboard" isCollapsed={false} onToggleCollapse={jest.fn()} />);
        return onNavigate;
    };
    it('aparece nos dois menus, mesmo em empresa com compra autorizada', async () => {
        const onNavigate = sidebar();
        await userEvent.click(screen.getByText('Serviços Terceiros'));
        expect(onNavigate).toHaveBeenCalledWith('services-invoices');
        const setActiveTab = jest.fn();
        const mobile = wrap(<BottomNav onManagementSelect={jest.fn()} activeTab="dashboard" setActiveTab={setActiveTab} />);
        await userEvent.click(within(mobile.container).getByText('Serviços Terceiros'));
        expect(setActiveTab).toHaveBeenCalledWith('services-invoices');
    });
    it('sem permissão: fora dos menus, e a tela não consulta dados', () => {
        mockAllowed = false;
        sidebar();
        wrap(<BottomNav onManagementSelect={jest.fn()} activeTab="dashboard" setActiveTab={jest.fn()} />);
        expect(screen.queryByText(/^NFs/)).not.toBeInTheDocument();
        wrap(<ServicesInvoicesScreen />);
        expect(screen.getByText(/sem permissão/i)).toBeInTheDocument();
        expect(svc.getServiceInvoices).not.toHaveBeenCalled();
    });
});

describe('lista', () => {
    it('mostra valor, abatido e saldo, e navega por mês de emissão', async () => {
        wrap(<ServicesInvoicesScreen />);
        const card = await screen.findByRole('button', { name: /^NF 154/ });
        expect(card).toHaveTextContent(/5\.000,00.*365,67.*4\.634,33/);
        await userEvent.click(screen.getByRole('button', { name: 'Mês anterior' }));
        expect(screen.queryByRole('button', { name: /^NF 154/ })).not.toBeInTheDocument();
        expect(screen.getByText('Nenhuma NF emitida no mês.')).toBeInTheDocument();
    });
    it('aba Prestadores', async () => {
        wrap(<ServicesInvoicesScreen />);
        await userEvent.click(screen.getByRole('tab', { name: 'Prestadores' }));
        expect(await screen.findByText('Mecânica Norte')).toBeInTheDocument();
        expect(screen.queryByText('Aço Sul')).not.toBeInTheDocument();
    });
});

describe('detalhe', () => {
    it('lista onde foi usada; finalizada e usada não edita nem exclui', async () => {
        svc.getServiceInvoiceUses.mockResolvedValue([{ ovsId: '4', visitId: '9', visitMask: '2345.1.2026.03', serviceDescription: 'Auxiliar mecânica', quantity: 7.7, unitPrice: 47.49, amount: 365.67 }]);
        await open(nf());
        const use = await screen.findByTestId('service-invoice-use');
        expect(use).toHaveTextContent('2345.1.2026.03');
        expect(use).toHaveTextContent('Auxiliar mecânica');
        expect(use).toHaveTextContent(/7,7 × R\$\s47,49/);
        expect(use).toHaveTextContent(/R\$\s365,67/);
        expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Excluir NF' })).not.toBeInTheDocument();
    });
    it('o número da visita é link e abre a visita', async () => {
        const onOpenVisit = jest.fn();
        svc.getServiceInvoiceUses.mockResolvedValue([{ ovsId: '4', visitId: '9', visitMask: '2345.1.2026.03', serviceDescription: 'Auxiliar mecânica', quantity: 1, unitPrice: 10, amount: 10 }]);
        wrap(<ServicesInvoicesScreen onOpenVisit={onOpenVisit} />);
        await userEvent.click(await screen.findByRole('button', { name: /^NF 154/ }));
        await userEvent.click(await screen.findByRole('button', { name: 'Visita 2345.1.2026.03' }));
        expect(onOpenVisit).toHaveBeenCalledWith('9');
    });
    it('sem uso: exclui depois de confirmar', async () => {
        await open(nf({ used: 0, balance: 5000 }));
        await userEvent.click(screen.getByRole('button', { name: 'Excluir NF' }));
        expect(svc.cancelServiceInvoice).not.toHaveBeenCalled();
        await userEvent.click(await screen.findByRole('button', { name: 'Excluir' }));
        await waitFor(() => expect(svc.cancelServiceInvoice).toHaveBeenCalledWith('1'));
    });
});

describe('formulário', () => {
    const draft = (over: Partial<ServiceInvoice> = {}) => nf({ status: 'draft', used: 0, balance: 5000, ...over });
    const edit = async (invoice: ServiceInvoice) => {
        await open(invoice);
        await userEvent.click(screen.getByRole('button', { name: 'Editar' }));
    };

    it('só oferece prestadores, e o cadastro novo já vem como prestador', async () => {
        wrap(<ServicesInvoicesScreen />);
        await userEvent.click(await screen.findByRole('button', { name: 'Nova NF' }));
        await userEvent.click(screen.getByRole('combobox', { name: /prestador/i }));
        expect(await screen.findByRole('option', { name: 'Mecânica Norte' })).toBeInTheDocument();
        expect(screen.getByRole('option', { name: 'Elétrica Leste' })).toBeInTheDocument();
        expect(screen.queryByRole('option', { name: 'Aço Sul' })).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: /cadastrar novo prestador/i }));
        expect(await screen.findByRole('radio', { name: 'Prest. serviço' })).toBeChecked();
    });

    it('campos faltando: avisa e não grava', async () => {
        wrap(<ServicesInvoicesScreen />);
        await userEvent.click(await screen.findByRole('button', { name: 'Nova NF' }));
        await userEvent.click(screen.getByRole('button', { name: 'Salvar rascunho' }));
        expect(toast.error).toHaveBeenCalledWith('Informe prestador, número, data de emissão, descrição e valor.');
        expect(svc.saveServiceInvoice).not.toHaveBeenCalled();
    });

    it('salva o rascunho com o valor digitado', async () => {
        await edit(draft());
        const value = screen.getByLabelText('Valor da NF *');
        await userEvent.clear(value);
        await userEvent.type(value, '123456');
        await userEvent.click(screen.getByRole('button', { name: 'Salvar rascunho' }));
        await waitFor(() => expect(svc.saveServiceInvoice).toHaveBeenCalledWith('1', expect.objectContaining({ supplierId: '2', number: '154', description: 'Rebobinamento', amount: 1234.56, filePath: 'materials/invoices/7/services/a.pdf' })));
        expect(svc.finalizeServiceInvoice).not.toHaveBeenCalled();
    });

    it('finalizar exige o PDF', async () => {
        await edit(draft({ filePath: undefined, fileName: undefined }));
        await userEvent.click(screen.getByRole('button', { name: 'Finalizar' }));
        expect(toast.error).toHaveBeenCalledWith('Anexe o PDF da NF para finalizar.');
        expect(svc.saveServiceInvoice).not.toHaveBeenCalled();
    });

    it('falha ao finalizar uma NF nova: a nova tentativa usa o mesmo rascunho', async () => {
        svc.finalizeServiceInvoice.mockRejectedValueOnce(new Error('sem rede'));
        wrap(<ServicesInvoicesScreen />);
        await userEvent.click(await screen.findByRole('button', { name: 'Nova NF' }));
        await userEvent.click(screen.getByRole('combobox', { name: /prestador/i }));
        await userEvent.click(await screen.findByRole('option', { name: 'Mecânica Norte' }));
        await userEvent.type(screen.getByLabelText('Número da NF *'), '9');
        await userEvent.type(screen.getByLabelText('Descrição *'), 'Solda');
        await userEvent.type(screen.getByLabelText('Valor da NF *'), '10000');
        await userEvent.upload(screen.getByLabelText('PDF da NF *'), new File(['x'], 'nf.pdf', { type: 'application/pdf' }));
        for (const id of [null, '41']) {
            await userEvent.click(screen.getByRole('button', { name: 'Finalizar' }));
            await userEvent.click(await within(screen.getByRole('dialog')).findByRole('button', { name: 'Finalizar NF' }));
            await waitFor(() => expect(svc.saveServiceInvoice).toHaveBeenLastCalledWith(id, expect.objectContaining({ number: '9', amount: 100 })));
        }
        expect(svc.finalizeServiceInvoice).toHaveBeenCalledTimes(2);
        // O PDF sobe uma vez só: a nova tentativa usa o caminho já gravado.
        expect(svc.uploadServiceInvoiceFile).toHaveBeenCalledTimes(1);
        expect(svc.saveServiceInvoice).toHaveBeenLastCalledWith('41', expect.objectContaining({ filePath: 'materials/invoices/7/services/1_nf.pdf', fileName: 'nf.pdf', file: undefined }));
        await waitFor(() => expect(toast.success).toHaveBeenCalledWith('NF finalizada.'));
    });
});

it('filtra pela empresa prestadora, começando pela empresa do usuário', async () => {
    svc.getServiceInvoices.mockResolvedValue([nf(), nf({ id: '2', number: '999', providerCompanyId: '8' })]);
    wrap(<ServicesInvoicesScreen />);
    expect(await screen.findByRole('button', { name: /^NF 154/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^NF 999/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('combobox', { name: /empresa/i }));
    const option = await screen.findByRole('option', { name: 'Terceirizada' });
    expect(option.querySelector('img')).toHaveAttribute('alt', 'Terceirizada'); // logo à esquerda do nome
    await userEvent.click(option);
    expect(await screen.findByRole('button', { name: /^NF 999/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^NF 154/ })).not.toBeInTheDocument();
});

it('empresa de outro contrato: só consulta, sem Nova NF, Editar ou Excluir', async () => {
    svc.getServiceInvoices.mockResolvedValue([nf(), nf({ id: '2', number: '999', providerCompanyId: '8', status: 'draft' })]);
    wrap(<ServicesInvoicesScreen />);
    expect(await screen.findByRole('button', { name: 'Nova NF' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('combobox', { name: /empresa/i }));
    await userEvent.click(await screen.findByRole('option', { name: 'Terceirizada' }));
    await userEvent.click(await screen.findByRole('button', { name: /^NF 999/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Excluir NF' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nova NF' })).not.toBeInTheDocument();
});
