import React from 'react';
import { render, screen } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../../../../services/core/queryClient';
import { UiVersionProvider } from '../../../../contexts/UiVersionContext';
import { MaterialInvoicesList } from './MaterialInvoicesList';
import { dataService } from '../../../../services/dataService';

// react-pdf é só ESM: o botão de relatório fica fora destes testes.
jest.mock('../../../../components/reports/MaterialInvoicesPDFButton', () => ({ MaterialInvoicesPDFButton: () => null }));
jest.mock('../../../../services/dataService', () => ({ dataService: { getMaterialInvoices: jest.fn() } }));
jest.mock('../../../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canCreate: () => true, canEdit: () => true, canDelete: () => true }) }));

beforeEach(() => localStorage.setItem('siges.nfs.month', '2026-12'));
const nota = (id: string, status: string) => ({
    id, number: id, supplierName: 'Ferramentas', issuedAt: '2026-12-04', warehouseName: 'Almoxarifado 01',
    isOpening: false, status, items: [{ quantity: 1, unitPrice: 10 }],
});

it.each([
    ['draft', 'Rascunho', 'text-amber-500'],
    ['finalized', 'Entrada realizada', 'text-[#10b981]'],
    ['cancelled', 'Cancelada', 'text-red-500'],
])('nota %s mostra o selo "%s" à direita do cartão', async (status, texto, cor) => {
    (dataService.getMaterialInvoices as jest.Mock).mockResolvedValue([nota('1', status)]);
    render(<QueryClientProvider client={createQueryClient()}><UiVersionProvider><MaterialInvoicesList embedded /></UiVersionProvider></QueryClientProvider>);
    const selo = await screen.findByText(texto);
    expect(selo).toHaveClass(cor);
    const cartao = selo.closest('button') as HTMLElement;
    expect(cartao).toHaveClass('justify-between');
    expect(cartao.lastElementChild).toBe(selo);
    // a situação não se repete na linha de detalhes
    expect(cartao.firstElementChild).not.toHaveTextContent(texto);
});
