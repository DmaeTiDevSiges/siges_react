import worker from './index';

/** Documentos de unidade no R2: ninguém apaga nem troca pela API de arquivos. */
const DOC = 'companies/1/units/9/documents/a.pdf';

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

describe('r2-files — documentos de unidade', () => {
    it('não apaga documento de unidade', async () => {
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
    });
});
