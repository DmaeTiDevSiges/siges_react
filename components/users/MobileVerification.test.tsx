import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockStatus = jest.fn();
const mockRequest = jest.fn();
const mockConfirm = jest.fn();
let mockOnline = true;
jest.mock('../../services/dataService', () => ({
    dataService: {
        getMobileVerificationStatus: (...a: unknown[]) => mockStatus(...a),
        requestMobileVerification: (...a: unknown[]) => mockRequest(...a),
        confirmMobileVerification: (...a: unknown[]) => mockConfirm(...a),
    },
}));
jest.mock('../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isConnected: mockOnline }) }));

import { MobileVerification } from './MobileVerification';

const NONE = { isVerified: false, verifiedAt: null, isSelf: false, sharedWith: [], pendingRequestId: null, pendingMobile: null };
const onVerified = jest.fn();

const open = async (props: Partial<React.ComponentProps<typeof MobileVerification>> = {}) => {
    await act(async () => {
        render(
            <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
                <MobileVerification userId="7" mobile="(51) 99999-8888" savedMobile="51999998888" onVerified={onVerified} {...props} />
            </QueryClientProvider>,
        );
    });
    // Os efeitos rodam ao sair do act: só então a consulta da situação começa.
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
};
const click = async (name: RegExp) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })); }); };
const typeCode = (value: string) => fireEvent.change(screen.getByLabelText(/Código/), { target: { value } });

beforeEach(() => {
    jest.clearAllMocks();
    mockOnline = true;
    mockStatus.mockResolvedValue(NONE);
    mockRequest.mockResolvedValue({ requestId: 'req-1', status: 'SENT' });
    mockConfirm.mockResolvedValue('OK');
});

it('verificado: mostra a data e quem mais usa o número', async () => {
    mockStatus.mockResolvedValue({ ...NONE, isVerified: true, verifiedAt: '2026-12-27T10:00:00', sharedWith: ['Ana', 'Caio'] });
    await open();
    expect(await screen.findByText(/Celular verificado em 27\/12\/2026/)).toBeTruthy();
    expect(screen.getByText('Também usado por Ana, Caio')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Enviar código/ })).toBeNull();
});

it('envia, confirma e avisa a tela', async () => {
    await open();
    await click(/Enviar código/);
    expect(mockRequest).toHaveBeenCalledWith('7', '(51) 99999-8888');
    const input = screen.getByLabelText(/Código/);
    expect(input.getAttribute('inputmode')).toBe('numeric');
    expect(input.getAttribute('autocomplete')).toBe('one-time-code');
    expect(screen.getByText(/final 8888/)).toBeTruthy();
    expect((screen.getByRole('button', { name: /Reenviar em 60 s/ }) as HTMLButtonElement).disabled).toBe(true);
    typeCode('482 913');
    await click(/Confirmar/);
    expect(mockConfirm).toHaveBeenCalledWith('req-1', '482 913');
    expect(onVerified).toHaveBeenCalledWith('51999998888');
});

it('número trocado na tela e ainda não salvo: oferece verificar o novo', async () => {
    mockStatus.mockResolvedValue({ ...NONE, isVerified: true, verifiedAt: '2026-12-27T10:00:00' });
    await open({ mobile: '(51) 92222-3333' });
    expect(screen.queryByText(/Celular verificado/)).toBeNull();
    await click(/Enviar código/);
    expect(mockRequest).toHaveBeenCalledWith('7', '(51) 92222-3333');
});

it.each([
    ['NO_WHATSAPP', 'Este número não tem WhatsApp.'],
    ['FAILED', 'Não foi possível enviar o código. Tente de novo.'],
])('envio %s: explica e libera o botão na hora', async (status, text) => {
    mockRequest.mockResolvedValue({ requestId: 'req-1', status });
    await open();
    await click(/Enviar código/);
    expect(screen.getByRole('alert').textContent).toBe(text);
    expect((screen.getByRole('button', { name: /Enviar código/ }) as HTMLButtonElement).disabled).toBe(false);
});

it('limite do banco: mostra a mensagem dele', async () => {
    mockRequest.mockRejectedValue(new Error('Aguarde 1 minuto para enviar outro código.'));
    await open();
    await click(/Enviar código/);
    expect(screen.getByRole('alert').textContent).toBe('Aguarde 1 minuto para enviar outro código.');
});

it.each([
    ['WRONG', 'Código incorreto.', true],
    ['EXPIRED', 'Código vencido. Envie outro.', false],
    ['LOCKED', 'Muitas tentativas. Envie outro código.', false],
])('código %s', async (result, text, keepsField) => {
    mockConfirm.mockResolvedValue(result);
    await open();
    await click(/Enviar código/);
    typeCode('111111');
    await click(/Confirmar/);
    expect(screen.getByRole('alert').textContent).toBe(text);
    expect(!!screen.queryByLabelText(/Código/)).toBe(keepsField);
    expect(onVerified).not.toHaveBeenCalled();
});

it('pedido pendente ao abrir: já pede o código', async () => {
    mockStatus.mockResolvedValue({ ...NONE, pendingRequestId: 'req-9', pendingMobile: '51933334444' });
    await open();
    expect(await screen.findByLabelText(/Código/)).toBeTruthy();
    expect(screen.getByText(/final 4444/)).toBeTruthy();
    typeCode('123456');
    await click(/Confirmar/);
    expect(mockConfirm).toHaveBeenCalledWith('req-9', '123456');
    expect(onVerified).toHaveBeenCalledWith('51933334444');
});

it('código incompleto não pode ser confirmado', async () => {
    await open();
    await click(/Enviar código/);
    typeCode('12345');
    expect((screen.getByRole('button', { name: /Confirmar/ }) as HTMLButtonElement).disabled).toBe(true);
});

it('sem internet: botão desabilitado, com explicação', async () => {
    mockOnline = false;
    await open();
    expect((screen.getByRole('button', { name: /Enviar código/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Conecte-se à internet/)).toBeTruthy();
});

it('sem permissão para consultar: não mostra nada', async () => {
    mockStatus.mockRejectedValue(new Error('Você não pode ver a verificação deste usuário.'));
    await open();
    expect(screen.queryByRole('button')).toBeNull();
});

it('celular incompleto: não oferece o envio', async () => {
    await open({ mobile: '(51) 999' });
    expect((screen.getByRole('button', { name: /Enviar código/ }) as HTMLButtonElement).disabled).toBe(true);
});

it('falha ao reconsultar: o campo do código continua na tela', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } });
    mockStatus.mockResolvedValue({ ...NONE, pendingRequestId: 'req-9', pendingMobile: '51933334444' });
    render(
        <QueryClientProvider client={client}>
            <MobileVerification userId="7" mobile="51999998888" savedMobile="51999998888" />
        </QueryClientProvider>,
    );
    expect(await screen.findByLabelText(/Código/)).toBeTruthy();
    mockStatus.mockRejectedValue(new Error('rede'));
    await act(async () => { await client.refetchQueries(); });
    // O React Query avisa a tela no ciclo seguinte.
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
    expect(client.getQueryState(['mobile-verification', '7'])?.status).toBe('error');
    expect(screen.queryByLabelText(/Código/)).toBeTruthy();
});

it('aberto sem internet: ao reconectar, consulta e oferece o envio', async () => {
    mockOnline = false;
    mockStatus.mockRejectedValue(new Error('rede'));
    const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 1, networkMode: 'always' } } });
    const tree = () => (
        <QueryClientProvider client={client}>
            <MobileVerification userId="7" mobile="51999998888" savedMobile="51999998888" />
        </QueryClientProvider>
    );
    const { rerender } = render(tree());
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
    mockOnline = true;
    mockStatus.mockResolvedValue(NONE);
    await act(async () => { rerender(tree()); });
    const button = await screen.findByRole('button', { name: /Enviar código/ });
    expect((button as HTMLButtonElement).disabled).toBe(false);
});
