import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MaterialPurchaseFormModal } from './MaterialPurchaseFormModal';
import { MaterialPurchaseAuthorizeModal } from './MaterialPurchaseAuthorizeModal';
import { dataService } from '../../../services/dataService';

jest.mock('../../../services/dataService', () => ({
    dataService: {
        getWarehouses: jest.fn().mockResolvedValue([{ id: '2', code: 'B', description: 'Almox B' }]),
        createMaterialPurchase: jest.fn().mockResolvedValue({}),
    },
}));
jest.mock('../../../services/core/supabase', () => ({
    supabase: { from: () => ({ select: () => ({ eq: () => Promise.resolve({ data: [{ id: '1', code: 'standard', description: 'Compra Padrão' }] }) }) }) },
}));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));

// Primeira renderização sob carga estoura os 5 s padrão.
jest.setTimeout(20000);

const type = async (field: HTMLElement, text: string) => { await userEvent.clear(field); await userEvent.type(field, text); };

describe('quantidade com fração na compra com autorização', () => {
    it('a solicitação guarda 2,5 (não 2) e soma o total com a fração', async () => {
        render(<MaterialPurchaseFormModal isOpen onClose={jest.fn()} onCreated={jest.fn()}
            material={{ id: '8', code: 'R1', description: 'Cabo', unit: 'M', priceUnit: 10 } as any}
            warehouseOptions={[{ id: '2', code: 'B', description: 'Almox B' }]} />);
        await userEvent.click(screen.getAllByRole('combobox')[0]);
        await userEvent.click(await screen.findByRole('option', { name: /Compra Padrão/ }));
        await userEvent.click(screen.getAllByRole('combobox')[1]);
        await userEvent.click(await screen.findByRole('option', { name: /Almox B/ }));
        await type(screen.getByLabelText('Quantidade *'), '2.5');
        expect(screen.getByText(/25,00/)).toBeInTheDocument();
        fireEvent.change(screen.getByLabelText('Justificativa *'), { target: { value: 'Reforma' } });
        await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
        await waitFor(() => expect(dataService.createMaterialPurchase).toHaveBeenCalledWith(expect.objectContaining({ quantity: 2.5, unitPrice: 10 })));
    });

    it('a autorização mantém e aceita fração', async () => {
        const onConfirm = jest.fn().mockResolvedValue(undefined);
        const purchase = { id: '4', purchase_type_id: '1', warehouse_id: '2', quantity: 2.5, unit_price: 10, justification: 'Reforma' };
        render(<MaterialPurchaseAuthorizeModal isOpen onClose={jest.fn()} purchase={purchase} onConfirm={onConfirm} />);
        await userEvent.type(screen.getByLabelText('Código *'), 'OC-1');
        expect(screen.getByLabelText('Quantidade *')).toHaveValue(2.5);
        await type(screen.getByLabelText('Quantidade *'), '3.75');
        await userEvent.click(screen.getByRole('button', { name: /confirmar autorização/i }));
        await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ quantity: 3.75 })));
    });
});
