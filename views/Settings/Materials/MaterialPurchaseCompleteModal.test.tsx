import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MaterialPurchaseCompleteModal } from './MaterialPurchaseCompleteModal';

jest.mock('../../../services/dataService', () => ({
    dataService: { getWarehouses: jest.fn().mockResolvedValue([{ id: '2', code: 'B', description: 'Almox B' }, { id: '3', code: 'C', description: 'Almox C' }]) },
}));
jest.mock('sonner', () => ({ toast: { error: jest.fn() } }));

const purchase = { id: '4', purchase_type_id: '1', warehouse_id: '2', quantity: 10, unit_price: 50, justification: '' };

// Primeira renderização sob carga estoura os 5 s padrão.
jest.setTimeout(20000);

describe('MaterialPurchaseCompleteModal', () => {
    it('aceita fração e devolve os valores alterados', async () => {
        const onConfirm = jest.fn().mockResolvedValue(undefined);
        render(<MaterialPurchaseCompleteModal isOpen onClose={jest.fn()} purchase={purchase} onConfirm={onConfirm} />);
        await userEvent.click(screen.getByRole('combobox'));
        await userEvent.click(await screen.findByRole('option', { name: /Almox C/ }));
        const qty = screen.getByDisplayValue('10');
        await userEvent.clear(qty);
        await userEvent.type(qty, '2.5');
        const price = screen.getByLabelText('Valor Unitário (R$) *');
        await userEvent.clear(price);
        await userEvent.type(price, '55');
        await userEvent.click(screen.getByRole('button', { name: /confirmar entrada/i }));
        await waitFor(() => expect(onConfirm).toHaveBeenCalledWith({ warehouseId: '3', quantity: 2.5, unitPrice: 55 }));
    });
});
