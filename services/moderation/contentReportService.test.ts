const mockRpc = jest.fn();
const mockOnline = jest.fn();
jest.mock('../core/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => mockRpc(...a) } }));
jest.mock('../offline/offlineConfig', () => ({ isOnline: () => mockOnline() }));

import { contentReportService as service } from './contentReportService';

beforeEach(() => {
    mockRpc.mockReset().mockResolvedValue({ data: true, error: null });
    mockOnline.mockReset().mockReturnValue(true);
});

it('chat: envia só o identificador da mensagem, nunca o texto', async () => {
    await expect(service.reportChatMessage('15', 'OFFENSIVE', '  grosseiro ')).resolves.toBe(true);
    expect(mockRpc).toHaveBeenCalledWith('fn_content_report_chat', { p_chat_id: 15, p_reason: 'OFFENSIVE', p_comments: 'grosseiro' });
});

it('Assistente: envia a visita e o texto da resposta', async () => {
    await service.reportAiAnswer('8', 'resposta', 'FALSE_INFO', '   ');
    expect(mockRpc).toHaveBeenCalledWith('fn_content_report_ai', { p_ov_id: 8, p_content: 'resposta', p_reason: 'FALSE_INFO', p_comments: null });
});

it('repetida devolve false', async () => {
    mockRpc.mockResolvedValue({ data: false, error: null });
    await expect(service.reportChatMessage('15', 'OTHER')).resolves.toBe(false);
});

it('sem internet avisa e não chama o banco', async () => {
    mockOnline.mockReturnValue(false);
    await expect(service.reportChatMessage('15', 'OTHER')).rejects.toThrow('Sem conexão');
    expect(mockRpc).not.toHaveBeenCalled();
});

it('erro do banco é repassado', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'Mensagem não encontrada.' } });
    await expect(service.reportChatMessage('15', 'OTHER')).rejects.toThrow('Mensagem não encontrada.');
});
