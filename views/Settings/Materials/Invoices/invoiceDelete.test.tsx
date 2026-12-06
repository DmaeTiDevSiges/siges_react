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
jest.mock('../../../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canCreate: () => true, canEdit: () => true, canDelete: () => true }) }));
let mockSuper = true;
jest.mock('../../../../contexts/AuthContext', () => ({ useOptionalAuth: () => ({ currentUser: { isAdminSuper: mockSuper } }) }));

const abrir = async (status = 'finalized', isOpening = false) => {
    (dataService.getMaterialInvoices as jest.Mock).mockResolvedValue([{
        id: '7', number: '123', series: '', supplierName: 'Ferramentas', issuedAt: '2026-12-04',
        warehouseName: 'Central', isOpening, status, items: [],
    }]);
    render(<QueryClientProvider client={createQueryClient()}><UiVersionProvider><MaterialInvoicesList embedded /></UiVersionProvider></QueryClientProvider>);
    await userEvent.click(await screen.findByText(isOpening ? 'Saldo inicial' : /NF 123/));
};
const excluir = () => screen.queryByRole('button', { name: 'Excluir NF' });

beforeEach(() => { mockSuper = true; (dataService.deleteFinalizedInvoice as jest.Mock).mockReset().mockResolvedValue(undefined); });

it('super admin exclui nota finalizada informando a justificativa', async () => {
    await abrir();
    await userEvent.click(excluir()!);
    const confirmar = () => userEvent.click(screen.getByRole('button', { name: 'Excluir definitivamente' }));
    await confirmar();
    expect(dataService.deleteFinalizedInvoice).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText('Justificativa *'), 'Digitada errada');
    await confirmar();
    await waitFor(() => expect(dataService.deleteFinalizedInvoice).toHaveBeenCalledWith('7', 'Digitada errada'));
});

it.each([
    ['quem não é super admin', false, 'finalized', false],
    ['rascunho', true, 'draft', false],
    ['saldo inicial', true, 'finalized', true],
])('não oferece a exclusão para %s', async (_, isSuper, status, isOpening) => {
    mockSuper = isSuper as boolean;
    await abrir(status as string, isOpening as boolean);
    expect(excluir()).not.toBeInTheDocument();
});
