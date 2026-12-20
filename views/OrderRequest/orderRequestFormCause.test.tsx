import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';

const mockUpdateOrder = jest.fn();
const mockGetOrderById = jest.fn();
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, {
        get: (_t, name: string) => (...args: unknown[]) => {
            if (name === 'updateOrder') return mockUpdateOrder(...args);
            if (name === 'getOrderById') return mockGetOrderById(...args);
            if (name === 'getOrderCauseReasons') return Promise.resolve([{ id: 1, description: 'CORRETIVA' }]);
            return Promise.resolve([]);
        },
    }),
}));
jest.mock('../../services/core/supabase', () => ({ supabase: {} }));
jest.mock('../../components/ui/OptimizedImage', () => ({ OptimizedImage: () => null }));
jest.mock('../../components/ui/PhotoViewer', () => ({ PhotoViewer: () => null }));
jest.mock('../../components/ui/ImageEditorModal', () => ({ ImageEditorModal: () => null }));
jest.mock('../../components/orderRequests/OrderRequestCardDetail', () => ({ OrderCardDetail: () => null }));
jest.mock('./OrderAlertCard', () => ({ OrderAlertCard: () => null }));
// Select simples: o que interessa aqui é o que o formulário grava.
jest.mock('../../components/ui/Select', () => ({
    Select: ({ label, value, onChange, options }: any) => (
        <select aria-label={label} value={value} onChange={onChange}>
            <option value="" />
            {options.map((o: any) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
    ),
}));

import { fireEvent } from '@testing-library/react';
import { OrderRequestForm, OrderRequestFormRef } from './OrderRequestForm';

const order: any = {
    id: '10', clientId: '1', unitId: '2', typeId: '3', typeSubId: '4', objectId: '5', priorityId: '6', contractId: '7',
    requestedServices: 'Trocar bomba', causeReasonId: 9, causeReasonDescription: 'CAUSA ANTIGA',
};

const open = async (mode: 'edit' | 'create', data = order) => {
    const ref = React.createRef<OrderRequestFormRef>();
    render(<OrderRequestForm ref={ref} onBack={() => {}} initialData={data} mode={mode} />);
    await act(async () => {});
    return ref;
};

beforeEach(() => {
    mockUpdateOrder.mockReset().mockResolvedValue({ id: '10' });
    mockGetOrderById.mockReset().mockResolvedValue(null);
});

describe('Edição de OS: campo Causa', () => {
    it('mostra a causa atual mesmo desativada e não a regrava sem alteração', async () => {
        const ref = await open('edit');
        expect(screen.getByLabelText('Causa')).toHaveDisplayValue('CAUSA ANTIGA');
        await act(async () => { await ref.current!.submit(); });
        expect(mockUpdateOrder).toHaveBeenCalledTimes(1);
        expect(mockUpdateOrder.mock.calls[0][1]).not.toHaveProperty('causeReasonId');
    });

    it.each([['1', 1], ['', null]])('grava a alteração (%p)', async (value, saved) => {
        const ref = await open('edit');
        fireEvent.change(screen.getByLabelText('Causa'), { target: { value } });
        await act(async () => { await ref.current!.submit(); });
        expect(mockUpdateOrder.mock.calls[0][1]).toHaveProperty('causeReasonId', saved);
    });

    it('OS aberta sem a causa carregada: busca a OS completa', async () => {
        mockGetOrderById.mockResolvedValue({ ...order, causeReasonId: 1 });
        await open('edit', { ...order, causeReasonId: undefined });
        await waitFor(() => expect(screen.getByLabelText('Causa')).toHaveDisplayValue('CORRETIVA'));
    });

    it('na aprovação o campo não se repete (a tela já tem "Causa da OS")', async () => {
        render(<OrderRequestForm onBack={() => {}} initialData={order} mode="edit" showCardHeader hideFooter />);
        await act(async () => {});
        expect(screen.queryByLabelText('Causa')).not.toBeInTheDocument();
    });

    it('na criação o campo não aparece', async () => {
        await open('create');
        expect(screen.queryByLabelText('Causa')).not.toBeInTheDocument();
    });
});
