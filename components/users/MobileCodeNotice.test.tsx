import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockStatus = jest.fn();
const mockConfirm = jest.fn();
jest.mock('../../services/dataService', () => ({
    dataService: {
        getMobileVerificationStatus: (...a: unknown[]) => mockStatus(...a),
        confirmMobileVerification: (...a: unknown[]) => mockConfirm(...a),
    },
}));
jest.mock('../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isConnected: true }) }));

import { MobileCodeNotice } from './MobileCodeNotice';

const NONE = { isVerified: false, verifiedAt: null, isSelf: false, sharedWith: [], pendingRequestId: null, pendingMobile: null };
const PENDING = { ...NONE, pendingRequestId: 'req-1', pendingMobile: '51999998888' };
const onVerified = jest.fn();
const TEXT = /código ao WhatsApp com final 8888/;

const open = async (blocked = false) => {
    await act(async () => {
        render(
            <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
                <MobileCodeNotice user={{ id: '7', mobile: '51911112222' }} blocked={blocked} onVerified={onVerified} />
            </QueryClientProvider>,
        );
    });
};

beforeEach(() => { jest.clearAllMocks(); mockStatus.mockResolvedValue(PENDING); mockConfirm.mockResolvedValue('OK'); });

it('com código pendente, convida a digitar; confirmado, avisa e fecha', async () => {
    await open();
    expect(await screen.findByText(TEXT)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Código/), { target: { value: '482913' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmar' })); });
    expect(mockConfirm).toHaveBeenCalledWith('req-1', '482913');
    expect(onVerified).toHaveBeenCalledWith('51999998888');
    expect(screen.queryByText(TEXT)).toBeNull();
});

it('código vencido: continua aberto, com a explicação', async () => {
    mockConfirm.mockResolvedValue('EXPIRED');
    await open();
    await screen.findByText(TEXT);
    fireEvent.change(screen.getByLabelText(/Código/), { target: { value: '482913' } });
    mockStatus.mockResolvedValue(NONE);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmar' })); });
    expect(screen.getByRole('alert').textContent).toBe('Código vencido. Envie outro.');
});

it('sem pedido ou com algo mais importante na frente: não aparece', async () => {
    mockStatus.mockResolvedValue(NONE);
    await open();
    expect(screen.queryByText(TEXT)).toBeNull();
    mockStatus.mockResolvedValue(PENDING);
    await open(true);
    expect(screen.queryByText(TEXT)).toBeNull();
});

it('fechado, não volta para o mesmo pedido, mas volta para um novo', async () => {
    await open();
    await screen.findByText(TEXT);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Agora não' })); });
    const refocus = async () => { await act(async () => { focusManager.setFocused(false); focusManager.setFocused(true); }); };
    await refocus();
    expect(mockStatus.mock.calls.length).toBeGreaterThan(1);
    expect(screen.queryByText(TEXT)).toBeNull();
    mockStatus.mockResolvedValue({ ...PENDING, pendingRequestId: 'req-2' });
    await refocus();
    expect(await screen.findByText(TEXT)).toBeTruthy();
});
