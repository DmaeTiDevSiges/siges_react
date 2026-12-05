import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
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
const lista = async () => {
    (dataService.getMaterialInvoices as jest.Mock).mockResolvedValue([dez, nov]);
    render(<QueryClientProvider client={createQueryClient()}><UiVersionProvider><MaterialInvoicesList embedded /></UiVersionProvider></QueryClientProvider>);
    await screen.findByText(/NF 100/);
};

it('busca por mês mostra só as NFs do mês, com o total', async () => {
    await lista();
    expect(screen.getByTestId('invoices-summary')).toHaveTextContent(/2 NFs.*R\$\s80,00/);
    fireEvent.change(screen.getByLabelText('Mês de emissão'), { target: { value: '2026-11' } });
    expect(screen.queryByText(/NF 100/)).not.toBeInTheDocument();
    expect(screen.getByText(/NF 200/)).toBeInTheDocument();
    expect(screen.getByTestId('invoices-summary')).toHaveTextContent(/1 NF ·.*R\$\s50,00/);
    fireEvent.change(screen.getByLabelText('Mês de emissão'), { target: { value: '2026-01' } });
    expect(screen.getByText('Nenhuma NF emitida no mês.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /pdf/i })).toBeDisabled();
});

it('botão PDF exporta as NFs do mês escolhido', async () => {
    await lista();
    fireEvent.change(screen.getByLabelText('Mês de emissão'), { target: { value: '2026-12' } });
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
