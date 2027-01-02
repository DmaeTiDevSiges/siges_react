import worker from './index';

/** Documentos no R2 que ninguém apaga nem troca pela API de arquivos. */
const IMMUTABLE = [
    ['documentos de unidade', 'companies/1/units/9/documents/a.pdf'],
    ['anexos de orçamento', 'companies/1/orders/9/budgets/4/a.pdf'],
];

let env: any;
let token = 0;

beforeEach(() => {
    env = {
        BUCKET: {
            head: jest.fn().mockResolvedValue(null),
            put: jest.fn().mockResolvedValue(undefined),
            delete: jest.fn().mockResolvedValue(undefined),
            get: jest.fn().mockResolvedValue({ arrayBuffer: async () => new ArrayBuffer(3), httpMetadata: {} }),
        },
        PRIVATE_BUCKET: {
            head: jest.fn().mockResolvedValue(null),
            put: jest.fn().mockResolvedValue(undefined),
            delete: jest.fn().mockResolvedValue(undefined),
            get: jest.fn().mockResolvedValue({ body: 'foto', httpMetadata: { contentType: 'image/webp' } }),
        },
        SUPABASE_URL: 'https://supabase.exemplo',
        SUPABASE_ANON_KEY: 'anon',
        ALLOWED_ORIGINS: '',
    };
    token += 1; // o worker guarda a autenticação em cache por token
    jest.spyOn(global, 'fetch').mockImplementation(async (url: any) =>
        new Response(JSON.stringify(String(url).includes('/auth/v1/user') ? { id: 'u' } : [{ id: 1 }]), { status: 200 }));
});

afterEach(() => jest.restoreAllMocks());

const auth = () => ({ Authorization: `Bearer t${token}` });

const call = (method: 'PUT' | 'DELETE', key: string) =>
    worker.fetch(new Request(`https://w/objects/${key}`, {
        method,
        headers: method === 'PUT' ? { ...auth(), 'Content-Length': '3' } : auth(),
        ...(method === 'PUT' ? { body: 'abc' } : {}),
    }), env);

const copy = (src: string, dest: string) =>
    worker.fetch(new Request('https://w/copy', { method: 'POST', headers: auth(), body: JSON.stringify({ src, dest }) }), env);

describe.each(IMMUTABLE)('r2-files — %s', (_name, DOC) => {
    it('não apaga o documento', async () => {
        const res = await call('DELETE', DOC);
        expect(res.status).toBe(403);
        expect(env.BUCKET.delete).not.toHaveBeenCalled();
    });

    it('não sobrescreve documento existente', async () => {
        env.BUCKET.head.mockResolvedValue({});
        expect((await call('PUT', DOC)).status).toBe(409);
        expect(env.BUCKET.put).not.toHaveBeenCalled();
    });

    it('grava documento novo', async () => {
        expect((await call('PUT', DOC)).status).toBe(200);
        expect(env.BUCKET.put).toHaveBeenCalled();
    });

    it('cópia para cima de documento existente é recusada', async () => {
        env.BUCKET.head.mockResolvedValue({});
        expect((await copy('companies/1/x.pdf', DOC)).status).toBe(409);
        expect(env.BUCKET.put).not.toHaveBeenCalled();
    });

    it('outros caminhos continuam apagáveis e sobrescrevíveis', async () => {
        env.BUCKET.head.mockResolvedValue({});
        expect((await call('DELETE', 'companies/1/assets/2/f.jpg')).status).toBe(200);
        expect((await call('PUT', 'companies/1/assets/2/f.jpg')).status).toBe(200);
        expect((await call('DELETE', 'companies/1/orders/9/foto.jpg')).status).toBe(200);
    });
});

describe('r2-files — assinaturas de visita', () => {
    it('grava a assinatura em signatures/visits/<id>/', async () => {
        expect((await call('PUT', 'signatures/visits/500/leader_1.png')).status).toBe(200);
        expect(env.BUCKET.put).toHaveBeenCalled();
    });

    it('não libera outros caminhos em signatures/', async () => {
        expect((await call('PUT', 'signatures/outra/1/a.png')).status).toBe(403);
        expect((await call('PUT', 'signatures/visits/abc/a.png')).status).toBe(403);
        expect(env.BUCKET.put).not.toHaveBeenCalled();
    });
});

describe('r2-files — clientes, etiquetas de ativo e checklist', () => {
    it.each([
        'clients/7/avatar_1.jpg',
        'clients/7/units/9/1.webp',
        'units_assets_tags/12/a_1.webp',
        'checklist/33/4/checklist_33_4_1.webp',
    ])('grava %s', async key => {
        expect((await call('PUT', key)).status).toBe(200);
    });

    it.each(['clients/abc/a.jpg', 'units_assets_tags/a.webp', 'checklist/abc/4/a.webp', 'outra/1/a.jpg'])('recusa %s', async key => {
        expect((await call('PUT', key)).status).toBe(403);
        expect(env.BUCKET.put).not.toHaveBeenCalled();
    });
});

describe('r2-files — notas fiscais de materiais', () => {
    it('grava o PDF da nota em materials/invoices/<empresa>/', async () => {
        expect((await call('PUT', 'materials/invoices/1/1700_nf.pdf')).status).toBe(200);
        expect(env.BUCKET.put).toHaveBeenCalled();
    });
});

describe('r2-files — lixeira (POST /trash)', () => {
    const trash = (keys: unknown) =>
        worker.fetch(new Request('https://w/trash', { method: 'POST', headers: auth(), body: JSON.stringify({ keys }) }), env);

    it('copia para trash/<caminho> e só então apaga o original', async () => {
        const res = await trash(['companies/3/assets/9/a.webp']);
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ moved: ['companies/3/assets/9/a.webp'], missing: [] });
        const [destKey, , options] = env.BUCKET.put.mock.calls[0];
        expect(destKey).toBe('trash/companies/3/assets/9/a.webp');
        expect(options.customMetadata.trashedBy).toBe('1');
        expect(env.BUCKET.delete).toHaveBeenCalledWith('companies/3/assets/9/a.webp');
        expect(env.BUCKET.put.mock.invocationCallOrder[0]).toBeLessThan(env.BUCKET.delete.mock.invocationCallOrder[0]);
    });

    it('arquivo inexistente é ignorado', async () => {
        env.BUCKET.get.mockResolvedValue(null);
        expect(await (await trash(['companies/3/assets/9/x.webp'])).json()).toEqual({ moved: [], missing: ['companies/3/assets/9/x.webp'] });
        expect(env.BUCKET.delete).not.toHaveBeenCalled();
    });

    it.each([
        ['caminho fora das áreas', ['trash/companies/3/a.webp'], 403],
        ['documento imutável', ['companies/1/units/9/documents/a.pdf'], 403],
        ['arquivo de outro usuário', ['users/2/a.webp'], 403],
        ['lista vazia', [], 400],
        ['lote grande demais', Array.from({ length: 31 }, (_, i) => `companies/1/a${i}.webp`), 400],
    ])('recusa %s sem mover nada', async (_n, keys, status) => {
        expect((await trash(keys)).status).toBe(status);
        expect(env.BUCKET.put).not.toHaveBeenCalled();
        expect(env.BUCKET.delete).not.toHaveBeenCalled();
    });

    describe('anexos de orçamento', () => {
        const KEY = 'companies/1/orders/9/budgets/4/a.pdf';
        const answer = (trashable: unknown) => jest.spyOn(global, 'fetch').mockImplementation(async (url: any) => {
            const u = String(url);
            if (u.includes('/auth/v1/user')) return new Response(JSON.stringify({ id: 'u' }), { status: 200 });
            if (u.includes('/rpc/fc_order_budget_files_trashable')) return new Response(JSON.stringify(trashable), { status: 200 });
            return new Response(JSON.stringify([{ id: 1 }]), { status: 200 });
        });

        it('vão para a lixeira quando o orçamento está excluído', async () => {
            const spy = answer(true);
            const res = await trash([KEY, 'companies/1/orders/9/budgets/4/b.xls']);
            expect(res.status).toBe(200);
            expect(env.BUCKET.put).toHaveBeenCalledWith(`trash/${KEY}`, expect.anything(), expect.anything());
            const rpc = spy.mock.calls.filter(([url]) => String(url).includes('/rpc/'));
            expect(rpc).toHaveLength(1); // mesma pasta: consulta o banco uma vez
            expect(JSON.parse(String((rpc[0][1] as RequestInit).body))).toEqual({ p_budget_id: 4, p_order_id: 9, p_company_id: 1 });
            expect((rpc[0][1] as any).headers.Authorization).toBe(`Bearer t${token}`);
        });

        it('orçamento não excluído: recusa sem mover nada', async () => {
            answer(false);
            expect((await trash([KEY])).status).toBe(403);
            expect(env.BUCKET.put).not.toHaveBeenCalled();
            expect(env.BUCKET.delete).not.toHaveBeenCalled();
        });

        it('DELETE direto continua recusado mesmo com o orçamento excluído', async () => {
            answer(true);
            expect((await call('DELETE', KEY)).status).toBe(403);
            expect(env.BUCKET.delete).not.toHaveBeenCalled();
        });
    });

    it('a lixeira não é lida pela rota de download', async () => {
        const res = await worker.fetch(new Request('https://w/objects/trash/companies/3/a.webp', { headers: auth() }), env);
        expect(res.status).toBe(403);
    });
});

describe('r2-files — fotos privadas da Comunidade', () => {
    const NAME = '0b8f6c1e-3d2a-4f5b-8c7d-9e0f1a2b3c4d';
    const MINE = `community/1/${NAME}.webp`; // o login simulado é o usuário 1
    const send = (method: string, key: string, headers: Record<string, string> = {}) =>
        worker.fetch(new Request(`https://w/private/${key}`, {
            method,
            headers: { ...auth(), ...(method === 'PUT' ? { 'Content-Length': '3', 'Content-Type': 'image/webp' } : {}), ...headers },
            ...(method === 'PUT' ? { body: 'abc' } : {}),
        }), env);
    const answer = (status: number, body: unknown) => jest.spyOn(global, 'fetch').mockImplementation(async (url: any) => {
        const u = String(url);
        if (u.includes('/auth/v1/user')) return new Response(JSON.stringify({ id: 'u' }), { status: 200 });
        if (u.includes('/rpc/fn_community_photo_can_view')) return new Response(JSON.stringify(body), { status });
        return new Response(JSON.stringify([{ id: 1 }]), { status: 200 });
    });

    // Nada da Comunidade pode cair no bucket público.
    afterEach(() => Object.values(env.BUCKET).forEach(fn => expect(fn).not.toHaveBeenCalled()));

    it('grava a foto na pasta da própria pessoa, só no bucket privado', async () => {
        const res = await send('PUT', MINE);
        expect(res.status).toBe(200);
        expect(env.PRIVATE_BUCKET.put.mock.calls[0][0]).toBe(MINE);
        expect(env.PRIVATE_BUCKET.put.mock.calls[0][2].httpMetadata.cacheControl).toBe('private, no-store');
    });

    it.each([
        ['pasta de outra pessoa', `community/2/${NAME}.webp`, 403],
        ['nome fora do padrão', 'community/1/foto.webp', 403],
        ['outra área', `companies/1/${NAME}.webp`, 403],
        ['subpasta', `community/1/x/${NAME}.webp`, 403],
        ['extensão que não é imagem', `community/1/${NAME}.svg`, 403],
    ])('recusa gravar: %s', async (_n, key, status) => {
        expect((await send('PUT', key)).status).toBe(status);
        expect(env.PRIVATE_BUCKET.put).not.toHaveBeenCalled();
    });

    it.each(['text/html', 'image/svg+xml', 'image/png'])('recusa tipo %s num arquivo .webp', async type => {
        expect((await send('PUT', MINE, { 'Content-Type': type })).status).toBe(415);
        expect(env.PRIVATE_BUCKET.put).not.toHaveBeenCalled();
    });

    it('não troca foto que já existe', async () => {
        env.PRIVATE_BUCKET.head.mockResolvedValue({});
        expect((await send('PUT', MINE)).status).toBe(409);
        expect(env.PRIVATE_BUCKET.put).not.toHaveBeenCalled();
    });

    it('recusa foto acima do limite', async () => {
        expect((await send('PUT', MINE, { 'Content-Length': String(26 * 1024 * 1024) })).status).toBe(413);
        expect(env.PRIVATE_BUCKET.put).not.toHaveBeenCalled();
    });

    it('entrega a foto a quem o banco libera, sem guardar cópia', async () => {
        const spy = answer(200, true);
        const res = await send('GET', `community/2/${NAME}.webp`);
        expect(res.status).toBe(200);
        expect(await res.text()).toBe('foto');
        expect(res.headers.get('Content-Type')).toBe('image/webp');
        expect(res.headers.get('Cache-Control')).toBe('private, no-store');
        expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
        const [, init] = spy.mock.calls.find(([u]) => String(u).includes('/rpc/'))! as [unknown, any];
        expect(JSON.parse(init.body)).toEqual({ p_path: `community/2/${NAME}.webp` });
        expect(init.headers.Authorization).toBe(`Bearer t${token}`);
    });

    it('pergunta ao banco a cada foto: liberação antiga não vale', async () => {
        answer(200, true);
        expect((await send('GET', MINE)).status).toBe(200);
        answer(200, false);
        expect((await send('GET', MINE)).status).toBe(404);
    });

    it.each([['banco nega', 200, false], ['banco com erro', 500, { message: 'x' }], ['resposta inesperada', 200, 'true']])(
        '%s: não lê o bucket', async (_n, status, body) => {
            answer(status, body);
            expect((await send('GET', MINE)).status).toBe(404);
            expect(env.PRIVATE_BUCKET.get).not.toHaveBeenCalled();
        });

    it('sem login: 401', async () => {
        const res = await worker.fetch(new Request(`https://w/private/${MINE}`), env);
        expect(res.status).toBe(401);
        expect(env.PRIVATE_BUCKET.get).not.toHaveBeenCalled();
    });

    it('não apaga', async () => {
        expect((await send('DELETE', MINE)).status).toBe(404);
        expect(env.PRIVATE_BUCKET.delete).not.toHaveBeenCalled();
    });

    it('as rotas comuns não alcançam a área da Comunidade', async () => {
        const get = await worker.fetch(new Request(`https://w/objects/${MINE}`, { headers: auth() }), env);
        const trash = await worker.fetch(new Request('https://w/trash', { method: 'POST', headers: auth(), body: JSON.stringify({ keys: [MINE] }) }), env);
        expect([get.status, (await call('PUT', MINE)).status, (await call('DELETE', MINE)).status, trash.status,
            (await copy(MINE, 'companies/1/a.webp')).status, (await copy('companies/1/a.webp', MINE)).status]).toEqual([403, 403, 403, 403, 403, 403]);
    });
});

describe('r2-files — limpeza diária das fotos da Comunidade', () => {
    const DAY = 86_400_000;
    const key = (n: number) => `community/7/11111111-1111-4111-8111-${String(n).padStart(12, '0')}.webp`;
    const photo = (n: number, days: number) => ({ key: key(n), uploaded: new Date(Date.now() - days * DAY) });
    /** O banco responde quais dos caminhos perguntados podem sair. */
    let purge: (paths: string[]) => Response;
    let asked: string[][];
    const run = () => worker.scheduled({}, env);

    beforeEach(() => {
        asked = [];
        purge = paths => new Response(JSON.stringify(paths));
        jest.spyOn(console, 'log').mockImplementation(() => undefined);
        (global.fetch as jest.Mock).mockImplementation(async (_url: string, init: RequestInit) => {
            const { p_paths } = JSON.parse(String(init.body));
            asked.push(p_paths);
            return purge(p_paths);
        });
        env.PRIVATE_BUCKET.list = jest.fn().mockResolvedValue({ objects: [photo(1, 40), photo(2, 29), photo(3, 31)], truncated: false });
    });

    it('só pergunta pelas enviadas há mais de 30 dias e apaga as que o banco liberou', async () => {
        purge = () => new Response(JSON.stringify([key(3)]));
        await run();
        expect(asked).toEqual([[key(1), key(3)]]);
        expect(env.PRIVATE_BUCKET.list).toHaveBeenCalledWith({ prefix: 'community/', cursor: undefined });
        expect(env.PRIVATE_BUCKET.delete).toHaveBeenCalledWith([key(3)]);
        expect(env.BUCKET.delete).not.toHaveBeenCalled();
    });

    it.each([
        ['erro do banco', () => new Response('x', { status: 500 })],
        ['resposta que não é lista', () => new Response('null')],
        ['resposta que não é JSON', () => new Response('oi')],
    ])('%s: não apaga nada e a execução falha', async (_name, response) => {
        purge = response;
        await expect(run()).rejects.toThrow();
        expect(env.PRIVATE_BUCKET.delete).not.toHaveBeenCalled();
    });

    it('caminho que não foi perguntado é ignorado', async () => {
        purge = () => new Response(JSON.stringify([key(2), key(9)]));
        await run();
        expect(env.PRIVATE_BUCKET.delete).not.toHaveBeenCalled();
    });

    it('percorre todas as páginas', async () => {
        env.PRIVATE_BUCKET.list
            .mockResolvedValueOnce({ objects: [photo(1, 40)], truncated: true, cursor: 'c' })
            .mockResolvedValueOnce({ objects: [photo(3, 40)], truncated: false });
        await run();
        expect(env.PRIVATE_BUCKET.list).toHaveBeenLastCalledWith({ prefix: 'community/', cursor: 'c' });
        expect(env.PRIVATE_BUCKET.delete.mock.calls).toEqual([[[key(1)]], [[key(3)]]]);
    });

    it('apaga no máximo 200 por dia', async () => {
        env.PRIVATE_BUCKET.list.mockResolvedValue({ objects: Array.from({ length: 300 }, (_, i) => photo(i, 40)), truncated: true, cursor: 'c' });
        await run();
        expect(env.PRIVATE_BUCKET.delete).toHaveBeenCalledTimes(1);
        expect(env.PRIVATE_BUCKET.delete.mock.calls[0][0]).toHaveLength(200);
    });
});
