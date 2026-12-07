import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../../../../services/core/queryClient';
import { UiVersionProvider } from '../../../../contexts/UiVersionContext';
import { MaterialInvoicesList } from './MaterialInvoicesList';
import { MaterialInvoiceDetailsModal } from './MaterialInvoiceDetailsModal';
import { armInvoiceReturn } from '../../../../utils/invoiceReturn';
import { dataService } from '../../../../services/dataService';

// react-pdf é só ESM: o botão de relatório fica fora destes testes.
jest.mock('../../../../components/reports/MaterialInvoicesPDFButton', () => ({ MaterialInvoicesPDFButton: () => null }));
jest.mock('../../../../services/dataService', () => ({ dataService: { getMaterialInvoices: jest.fn(), attachInvoiceFile: jest.fn(), getMaterialById: jest.fn() } }));
jest.mock('../../../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: () => true, canCreate: () => true, canEdit: () => true, canDelete: () => true }) }));
jest.mock('../../../../services/media/r2PublicUrl', () => ({ r2PublicUrl: (p: string, f: string) => `https://arquivos/${p}/${f}` }));

beforeEach(() => localStorage.setItem('siges.nfs.month', '2026-12'));
const nota = (over: object = {}) => ({
    id: '1', providerCompanyId: '7', supplierId: '3', supplierName: 'Ferramentas', number: '123456', series: '', issuedAt: '2026-12-04',
    warehouseId: '2', warehouseName: 'Almoxarifado 01', isOpening: false, status: 'finalized' as const,
    filePath: 'materials/invoices/7/1_nf.pdf', fileName: 'nf.pdf',
    items: [{ id: '1', materialId: '8', materialDescription: 'Rolamento', quantity: 10, unitPrice: 10, balance: 8 }], ...over,
});
const lista = async (n: object) => {
    (dataService.getMaterialInvoices as jest.Mock).mockResolvedValue([n]);
    render(<QueryClientProvider client={createQueryClient()}><UiVersionProvider><MaterialInvoicesList embedded /></UiVersionProvider></QueryClientProvider>);
    await screen.findByText(/NF 123456/);
};
let open: jest.SpyInstance;
beforeEach(() => { open = jest.spyOn(window, 'open').mockImplementation(() => null); });
afterEach(() => open.mockRestore());

it('cartão: selo "Entrada realizada", uso e botão PDF que abre o anexo sem abrir os detalhes', async () => {
    await lista(nota());
    expect(screen.getByText('Entrada realizada')).toBeInTheDocument();
    expect(screen.getByText('Parcialmente usada · 20%')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ver PDF da NF 123456' }));
    expect(open).toHaveBeenCalledWith('https://arquivos/materials/invoices/7/1_nf.pdf', '_blank', 'noopener');
    expect(screen.queryByTestId('invoice-header')).not.toBeInTheDocument();
});

it('sem anexo não há botão', async () => {
    await lista(nota({ filePath: undefined }));
    expect(screen.queryByRole('button', { name: /ver pdf/i })).not.toBeInTheDocument();
});

it('detalhes: botão PDF padrão e uso no cabeçalho', async () => {
    render(<UiVersionProvider><MaterialInvoiceDetailsModal invoice={nota()} onClose={jest.fn()} /></UiVersionProvider>);
    expect(screen.getByTestId('invoice-header')).toHaveTextContent('Parcialmente usada · 20%');
    await userEvent.click(screen.getByRole('button', { name: /pdf/i }));
    expect(open).toHaveBeenCalledTimes(1);
});

it('nota finalizada sem anexo recebe o PDF e passa a mostrar o botão', async () => {
    (dataService.attachInvoiceFile as jest.Mock).mockResolvedValue('materials/invoices/7/2_nf.pdf');
    await lista(nota({ filePath: undefined }));
    await userEvent.click(screen.getByText(/NF 123456/));
    const pdf = new File(['x'], 'nf.pdf', { type: 'application/pdf' });
    await userEvent.upload(screen.getByLabelText('Anexar PDF'), pdf);
    expect(dataService.attachInvoiceFile).toHaveBeenCalledWith('1', pdf);
    expect(await screen.findByRole('button', { name: /pdf/i, hidden: false })).toBeInTheDocument();
    expect(screen.queryByLabelText('Anexar PDF')).not.toBeInTheDocument();
});

it('nota com anexo não oferece anexar de novo', async () => {
    await lista(nota());
    await userEvent.click(screen.getByText(/NF 123456/));
    expect(screen.queryByLabelText('Anexar PDF')).not.toBeInTheDocument();
});

it('clicar no material da nota abre o detalhe do material', async () => {
    const material = { id: '8', description: 'Rolamento' };
    (dataService.getMaterialById as jest.Mock).mockResolvedValue(material);
    (dataService.getMaterialInvoices as jest.Mock).mockResolvedValue([nota()]);
    const onSelect = jest.fn();
    render(<QueryClientProvider client={createQueryClient()}><UiVersionProvider><MaterialInvoicesList embedded onSelectMaterial={onSelect} /></UiVersionProvider></QueryClientProvider>);
    await userEvent.click(await screen.findByText(/NF 123456/));
    await userEvent.click(screen.getByRole('button', { name: 'Abrir Rolamento' }));
    expect(dataService.getMaterialById).toHaveBeenCalledWith('8');
    expect(onSelect).toHaveBeenCalledWith(material);

    // Voltar do material: a lista monta de novo com a mesma nota aberta.
    cleanup();
    armInvoiceReturn();
    await lista(nota());
    expect(await screen.findByTestId('invoice-header')).toBeInTheDocument();
    cleanup();
    await lista(nota());
    expect(screen.queryByTestId('invoice-header')).not.toBeInTheDocument();
});
