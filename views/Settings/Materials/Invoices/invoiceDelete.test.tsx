import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../../../../services/core/queryClient';
import { UiVersionProvider } from '../../../../contexts/UiVersionContext';
import { MaterialInvoicesList } from './MaterialInvoicesList';
import { dataService } from '../../../../services/dataService';

jest.mock('../../../../components/reports/MaterialInvoicesPDFButton', () => ({ MaterialInvoicesPDFButton: () => null }));
jest.mock('../../../../services/dataService', () => ({ dataService: { getMaterialInvoices: jest.fn(), deleteFinalizedInvoice: jest.fn() } }));
jest.mock('../../../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canCreate: () => true, canEdit: () => true, canDelete: () => false, canView: () => mockCanView }) }));
let mockCanView = true;
let mockSuper = true;
jest.mock('../../../../contexts/AuthContext', () => ({ useOptionalAuth: () => ({ currentUser: { isAdminSuper: mockSuper } }) }));

beforeEach(() => localStorage.setItem('siges.nfs.month', '2026-12'));
const item = (balance: number) => ({ id: '1', materialId: '2', materialDescription: 'Cabo', quantity: 5, unitPrice: 10, balance });
const abrir = async (status = 'finalized', isOpening = false, items = [item(5)]) => {
    (dataService.getMaterialInvoices as jest.Mock).mockResolvedValue([{
        id: '7', number: '123', series: '', supplierName: 'Ferramentas', issuedAt: '2026-12-04',
        warehouseName: 'Central', isOpening, status, items,
    }]);
    render(<QueryClientProvider client={createQueryClient()}><UiVersionProvider><MaterialInvoicesList embedded /></UiVersionProvider></QueryClientProvider>);
    if (!isOpening) await userEvent.click(await screen.findByText(/NF 123/));
};
const excluir = () => screen.queryByRole('button', { name: 'Excluir NF' });

beforeEach(() => { mockSuper = true; mockCanView = true; (dataService.deleteFinalizedInvoice as jest.Mock).mockReset().mockResolvedValue(undefined); });

it('super admin exclui nota finalizada informando a justificativa', async () => {
    await abrir();
    expect(excluir()).toHaveClass('bg-red-600', 'text-white');
    await userEvent.click(excluir()!);
    const confirmar = () => userEvent.click(screen.getByRole('button', { name: 'Excluir definitivamente' }));
    await confirmar();
    expect(dataService.deleteFinalizedInvoice).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText('Justificativa *'), 'Digitada errada');
    await confirmar();
    await waitFor(() => expect(dataService.deleteFinalizedInvoice).toHaveBeenCalledWith('7', 'Digitada errada'));
});

it.each([
    ['rascunho', true, 'draft', false],
])('não oferece a exclusão para %s', async (_, isSuper, status, isOpening) => {
    mockSuper = isSuper as boolean;
    await abrir(status as string, isOpening as boolean);
    expect(excluir()).not.toBeInTheDocument();
});

it('quem acessa a página das notas exclui a nota sem uso', async () => {
    mockSuper = false;
    await abrir();
    await userEvent.click(excluir()!);
    expect(screen.getByText(/nada dela foi usado/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Justificativa *'), 'Duplicada');
    await userEvent.click(screen.getByRole('button', { name: 'Excluir definitivamente' }));
    await waitFor(() => expect(dataService.deleteFinalizedInvoice).toHaveBeenCalledWith('7', 'Duplicada'));
});

it.each([
    ['sem acesso à página', false, [item(5)]],
    ['com a nota já usada', true, [item(4)]],
    ['com item ajustado', true, [{ ...item(5), isAdjusted: true }]],
])('não oferece a exclusão a quem não é super admin %s', async (_, allowed, items) => {
    mockSuper = false;
    mockCanView = allowed as boolean;
    await abrir('finalized', false, items as ReturnType<typeof item>[]);
    expect(excluir()).not.toBeInTheDocument();
});

it('super admin continua excluindo nota já usada', async () => {
    await abrir('finalized', false, [item(4)]);
    expect(excluir()).toBeInTheDocument();
});

it('não lista o saldo inicial entre as NFs de entrada', async () => {
    await abrir('finalized', true);
    expect(await screen.findByText('Nenhuma nota registrada.')).toBeInTheDocument();
    expect(screen.queryByText('Saldo inicial')).not.toBeInTheDocument();
});
