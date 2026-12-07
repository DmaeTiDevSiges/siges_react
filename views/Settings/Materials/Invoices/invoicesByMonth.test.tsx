import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../../../../services/core/queryClient';
import { UiVersionProvider } from '../../../../contexts/UiVersionContext';
import { MaterialInvoicesList } from './MaterialInvoicesList';
import { MaterialInvoicesDocument } from '../../../../components/reports/MaterialInvoicesDocument';
import { dataService } from '../../../../services/dataService';
import { FileUtils } from '../../../../utils/FileUtils';

jest.mock('@react-pdf/renderer', () => ({ ...require('../../../../tests/reactPdfStub'), pdf: () => ({ toBlob: async () => new Blob(['x']) }) }));
jest.mock('../../../../utils/FileUtils', () => ({ FileUtils: { downloadFile: jest.fn() } }));
jest.mock('../../../../utils/PdfImageUtils', () => ({ getLogoBase64: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../../../services/dataService', () => ({ dataService: { getMaterialInvoices: jest.fn() } }));
jest.mock('../../../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canCreate: () => true, canEdit: () => true, canDelete: () => true }) }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn(), loading: jest.fn() } }));

const nf = (id: string, issuedAt: string, quantity: number) => ({
    id, number: id, series: '', supplierName: 'Ferramentas', issuedAt, warehouseName: 'Central', isOpening: false, status: 'finalized' as const,
    providerCompanyId: '7', supplierId: '3', warehouseId: '2',
    items: [{ id, materialId: '8', materialDescription: 'Rolamento', quantity, unitPrice: 10, balance: quantity }],
});
const dez = nf('100', '2026-12-04', 3);
const nov = nf('200', '2026-11-10', 5);
// "Hoje" fixo: a primeira seta parte do mês atual.
jest.mock('../../../../utils/formatters', () => ({ ...jest.requireActual('../../../../utils/formatters'), getBrazilDateInputValue: () => '2026-12-07' }));
const anterior = () => userEvent.click(screen.getByRole('button', { name: 'Mês anterior' }));
const proximo = () => userEvent.click(screen.getByRole('button', { name: 'Próximo mês' }));
const mes = () => screen.getByTestId('invoices-month');
const lista = async () => {
    (dataService.getMaterialInvoices as jest.Mock).mockResolvedValue([dez, nov]);
    render(<QueryClientProvider client={createQueryClient()}><UiVersionProvider><MaterialInvoicesList embedded /></UiVersionProvider></QueryClientProvider>);
    await screen.findByText(/NF 100/);
};

beforeEach(() => localStorage.clear());

it('abre no mês atual e navega pelas setas, com o total do mês', async () => {
    await lista();
    expect(mes()).toHaveTextContent('12/2026');
    expect(screen.queryByText(/NF 200/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Todas' })).not.toBeInTheDocument();
    expect(screen.getByTestId('invoices-summary')).toHaveTextContent(/1 NF ·.*R\$\s30,00/);
    await anterior();
    expect(screen.queryByText(/NF 100/)).not.toBeInTheDocument();
    expect(screen.getByText(/NF 200/)).toBeInTheDocument();
    await proximo();
    await proximo();
    expect(mes()).toHaveTextContent('01/2027');
    expect(screen.getByText('Nenhuma NF emitida no mês.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /pdf/i })).toBeDisabled();
});

it('reabre no último mês escolhido', async () => {
    await lista();
    await anterior();
    cleanup();
    render(<QueryClientProvider client={createQueryClient()}><UiVersionProvider><MaterialInvoicesList embedded /></UiVersionProvider></QueryClientProvider>);
    expect(await screen.findByText(/NF 200/)).toBeInTheDocument();
    expect(mes()).toHaveTextContent('11/2026');
});

it('botão PDF exporta as NFs do mês escolhido', async () => {
    await lista();
    await userEvent.click(screen.getByRole('button', { name: /pdf/i }));
    await waitFor(() => expect(FileUtils.downloadFile).toHaveBeenCalledWith(expect.anything(), expect.stringMatching(/^nfs-entrada_2026-12.*\.pdf$/)));
});

it('o relatório traz as NFs, os materiais e o total', () => {
    render(<MaterialInvoicesDocument invoices={[dez]} month="2026-12" />);
    expect(screen.getByText('NFs de entrada — 12/2026')).toBeInTheDocument();
    expect(screen.getByText('100')).toBeInTheDocument();
    expect(screen.getByText(/Rolamento/)).toBeInTheDocument();
    expect(screen.getAllByText(/R\$\s30,00/).length).toBeGreaterThan(0);
});
