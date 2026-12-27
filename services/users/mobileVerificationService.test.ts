const mockRpc = jest.fn();
const mockTrigger = jest.fn();
jest.mock('../core/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => mockRpc(...a) } }));
jest.mock('../core/apiN8nService', () => ({ apiN8nService: { triggerWebhook: (...a: unknown[]) => mockTrigger(...a) } }));

const mockInvalidate = jest.fn();
jest.mock('./usersService', () => ({ invalidateCurrentUserCache: () => mockInvalidate() }));

import { mobileVerificationService as service } from './mobileVerificationService';

beforeEach(() => { mockRpc.mockReset(); mockTrigger.mockReset(); mockInvalidate.mockReset(); });

describe('requestCode', () => {
    it('pede ao banco e aciona o envio só com o identificador', async () => {
        mockRpc.mockResolvedValue({ data: 'req-1', error: null });
        mockTrigger.mockResolvedValue({ status: 'SENT' });
        await expect(service.requestCode('7', '(51) 99999-8888')).resolves.toEqual({ requestId: 'req-1', status: 'SENT' });
        expect(mockRpc).toHaveBeenCalledWith('fn_mobile_verification_request', { p_user_id: 7, p_mobile: '51999998888' });
        expect(mockTrigger).toHaveBeenCalledWith('webhook/siges-mobile-verification', { request_id: 'req-1' }, 30000);
    });

    it('número sem WhatsApp', async () => {
        mockRpc.mockResolvedValue({ data: 'req-1', error: null });
        mockTrigger.mockResolvedValue({ status: 'NO_WHATSAPP' });
        await expect(service.requestCode('7', '51999998888')).resolves.toEqual({ requestId: 'req-1', status: 'NO_WHATSAPP' });
    });

    it.each([
        ['n8n fora do ar', () => mockTrigger.mockRejectedValue(new Error('rede'))],
        ['resposta sem status', () => mockTrigger.mockResolvedValue({})],
        ['endereço do n8n não configurado', () => mockTrigger.mockResolvedValue(undefined)],
    ])('%s: FAILED', async (_caso, prepare) => {
        mockRpc.mockResolvedValue({ data: 'req-1', error: null });
        prepare();
        await expect(service.requestCode('7', '51999998888')).resolves.toEqual({ requestId: 'req-1', status: 'FAILED' });
    });

    it('limite atingido: a mensagem do banco chega e nada é enviado', async () => {
        mockRpc.mockResolvedValue({ data: null, error: { message: 'Aguarde 1 minuto para enviar outro código.' } });
        await expect(service.requestCode('7', '51999998888')).rejects.toThrow('Aguarde 1 minuto para enviar outro código.');
        expect(mockTrigger).not.toHaveBeenCalled();
    });
});

it('confirmCode aceita o código colado com espaço ou hífen', async () => {
    mockRpc.mockResolvedValue({ data: 'OK', error: null });
    await expect(service.confirmCode('req-1', ' 482-913 ')).resolves.toBe('OK');
    expect(mockRpc).toHaveBeenCalledWith('fn_mobile_verification_confirm', { p_request_id: 'req-1', p_code: '482913' });
});

it.each([['OK', 1], ['WRONG', 0]])('confirmCode %s: descarta o cadastro em cache só quando o número mudou', async (result, times) => {
    mockRpc.mockResolvedValue({ data: result, error: null });
    await service.confirmCode('req-1', '482913');
    expect(mockInvalidate).toHaveBeenCalledTimes(times);
});

it('getStatus traduz a linha do banco', async () => {
    mockRpc.mockResolvedValue({ data: [{
        is_verified: true, verified_at: '2026-12-27T10:00:00', is_self: false, shared_with: ['Ana'],
        pending_request_id: null, pending_mobile: null, pending_expires_at: null,
    }], error: null });
    await expect(service.getStatus('7')).resolves.toEqual({
        isVerified: true, verifiedAt: '2026-12-27T10:00:00', isSelf: false, sharedWith: ['Ana'],
        pendingRequestId: null, pendingMobile: null,
    });
});
