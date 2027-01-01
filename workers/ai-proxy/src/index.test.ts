import worker from './index';

const BRIEF = { channel: 'linkedin', before: 'Bomba travada', activities: 'Troca', after: 'Operando', result: '', duration: '', clientName: null };
const env = { SUPABASE_URL: 'https://supabase.exemplo', SUPABASE_ANON_KEY: 'anon', GEMINI_API_KEY: 'segredo', ALLOWED_ORIGINS: 'https://app.exemplo' };

let allowed: boolean;
let loginOk: boolean;
let gemini: () => Response;
let calls: { url: string; init?: RequestInit }[];

const answer = (text: string) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }));

beforeEach(() => {
    allowed = true;
    loginOk = true;
    calls = [];
    gemini = () => answer(JSON.stringify({ body: 'Post', questions: ['Qual o prazo?'] }));
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.spyOn(global, 'fetch').mockImplementation(async (url: any, init?: RequestInit) => {
        calls.push({ url: String(url), init });
        if (String(url).includes('/auth/v1/user')) return new Response('{"id":"u"}', { status: loginOk ? 200 : 401 });
        if (String(url).includes('/rpc/fc_has_route_permission')) return new Response(JSON.stringify(allowed));
        return gemini();
    });
});
afterEach(() => jest.restoreAllMocks());

const post = (body: unknown = BRIEF, headers: Record<string, string> = { Authorization: 'Bearer t' }) =>
    worker.fetch(new Request('https://w/marketing-draft', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) }), env);
const geminiCall = () => calls.find(c => c.url.includes('generativelanguage'));

it('devolve o texto e as perguntas', async () => {
    const res = await post();
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ body: 'Post', questions: ['Qual o prazo?'] });
});

it('a chave vai no header, nunca na URL', async () => {
    await post();
    expect(geminiCall()!.url).not.toContain('segredo');
    expect((geminiCall()!.init!.headers as Record<string, string>)['x-goog-api-key']).toBe('segredo');
});

it('pergunta ao banco pela permissão de divulgar', async () => {
    await post();
    const call = calls.find(c => c.url.includes('/rpc/'))!;
    expect(JSON.parse(String(call.init!.body))).toEqual({ p_route_key: 'marketing_posts', p_action: 'view' });
    expect((call.init!.headers as Record<string, string>).Authorization).toBe('Bearer t');
});

it('sem login: 401 e não chama a IA', async () => {
    expect((await post(BRIEF, {})).status).toBe(401);
    loginOk = false;
    expect((await post()).status).toBe(401);
    expect(geminiCall()).toBeUndefined();
});

it('sem a permissão de divulgar: 403 e não chama a IA', async () => {
    allowed = false;
    expect((await post()).status).toBe(403);
    expect(geminiCall()).toBeUndefined();
});

it.each([
    ['JSON quebrado', '{'],
    ['canal desconhecido', { ...BRIEF, channel: 'x' }],
    ['campo que não é texto', { ...BRIEF, before: 3 }],
    ['longo demais', { ...BRIEF, before: 'a'.repeat(10_001) }],
])('corpo inválido (%s): 400', async (_name, body) => {
    expect((await post(body)).status).toBe(400);
    expect(geminiCall()).toBeUndefined();
});

it.each([
    ['erro', () => new Response('segredo', { status: 500 })],
    ['resposta que não é JSON', () => answer('oi')],
    ['texto vazio', () => answer('{"body":" ","questions":[]}')],
])('IA com %s: 502 sem vazar a chave', async (_name, response) => {
    gemini = response;
    const res = await post();
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain('segredo');
});

it('CORS só para as origens permitidas', async () => {
    const preflight = (origin: string) => worker.fetch(new Request('https://w/marketing-draft', { method: 'OPTIONS', headers: { Origin: origin } }), env);
    expect((await preflight('https://app.exemplo')).headers.get('Access-Control-Allow-Origin')).toBe('https://app.exemplo');
    const other = await preflight('https://outro.exemplo');
    expect(other.status).toBe(403);
    expect(other.headers.get('Access-Control-Allow-Origin')).toBeNull();
});

it('Comunidade: escreve para a equipe, sem convite para contratar', async () => {
    expect((await post({ ...BRIEF, channel: 'community' })).status).toBe(200);
    const sent = String(geminiCall()!.init!.body);
    expect(sent).toContain('equipe interna');
    expect(sent).not.toContain('pode contratar');
    expect(sent).not.toContain('convite para contato');
});

it('LinkedIn continua falando com quem pode contratar', async () => {
    await post();
    const sent = String(geminiCall()!.init!.body);
    expect(sent).toContain('pode contratar');
    expect(sent).toContain('convite para contato');
});
