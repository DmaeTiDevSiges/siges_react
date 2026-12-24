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
