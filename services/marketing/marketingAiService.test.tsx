// .tsx: roda no projeto "ui", que traduz import.meta.env.
const mockSession = jest.fn();
jest.mock('../core/supabase', () => ({ supabase: { auth: { getSession: () => mockSession() } } }));

import { marketingAiService as service } from './marketingAiService';
import type { MarketingBrief } from '../../utils/marketingRules';

const BRIEF: MarketingBrief = { channel: 'linkedin', before: 'a', activities: 'b', after: 'c', result: '', duration: '', clientName: null };
const GENERIC = 'Não foi possível gerar o texto. Tente de novo ou escreva à mão.';
const mockFetch = jest.fn();
const originalFetch = global.fetch;

beforeEach(() => {
    process.env.VITE_AI_WORKER_URL = 'https://ai.exemplo/';
    mockSession.mockReset().mockResolvedValue({ data: { session: { access_token: 'tk' } } });
    mockFetch.mockReset().mockResolvedValue({ ok: true, json: async () => ({ body: 'Post', questions: [] }) });
    global.fetch = mockFetch as unknown as typeof fetch;
});
afterAll(() => { global.fetch = originalFetch; delete process.env.VITE_AI_WORKER_URL; });

it('envia o resumo com o token da sessão', async () => {
    await expect(service.generateMarketingDraft(BRIEF)).resolves.toEqual({ body: 'Post', questions: [] });
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('https://ai.exemplo/marketing-draft');
    expect(init.headers.Authorization).toBe('Bearer tk');
    expect(JSON.parse(init.body)).toEqual(BRIEF);
});

it('sem endereço configurado, avisa', async () => {
    process.env.VITE_AI_WORKER_URL = '';
    await expect(service.generateMarketingDraft(BRIEF)).rejects.toThrow('Assistente de divulgação não configurado.');
    expect(mockFetch).not.toHaveBeenCalled();
});

it('qualquer falha vira a mesma orientação', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockFetch.mockRejectedValueOnce(new Error('rede'));
    await expect(service.generateMarketingDraft(BRIEF)).rejects.toThrow(GENERIC);
    mockFetch.mockResolvedValueOnce({ ok: false, status: 502, json: async () => ({}) });
    await expect(service.generateMarketingDraft(BRIEF)).rejects.toThrow(GENERIC);
});
