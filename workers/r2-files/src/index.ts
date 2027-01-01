/**
 * siges-files — Cloudflare Worker que intermedia o acesso ao bucket R2.
 *
 * Por quê: o app usava a chave S3 do R2 (VITE_R2_SECRET_ACCESS_KEY), que ia
 * embutida no JavaScript público e no APK. Este Worker acessa o bucket por
 * *binding* (sem chave nenhuma) e só atende usuários logados no Supabase.
 *
 * Rotas (todas exigem `Authorization: Bearer <access_token do Supabase>`):
 *   PUT    /objects/<caminho>   upload (corpo = arquivo)
 *   GET    /objects/<caminho>   download
 *   DELETE /objects/<caminho>   exclusão definitiva (o app não usa: r2Service.deleteFile
 *                                move para a lixeira via /trash)
 *   POST   /copy                cópia  { "src": "<caminho>", "dest": "<caminho>" }
 *   POST   /trash               move para a lixeira { "keys": ["<caminho>", ...] }
 *                                (vai para trash/<caminho>; a lixeira não é lida
 *                                 nem gravada pelas outras rotas)
 *   PUT    /private/<caminho>   foto da Comunidade (bucket privado, sem endereço público)
 *   GET    /private/<caminho>   só se o banco confirmar que a pessoa pode ver a publicação
 *
 * Regras de caminho:
 *   - só estas áreas, sempre seguidas de um id numérico: `companies/`, `users/`,
 *     `clients/`, `units_assets_tags/`, `signatures/visits/`, `materials/invoices/` e `checklist/`
 *   - sem `..`, `//`, barra inicial, caracteres de controle; até 512 caracteres
 *   - `users/<id>/...` só pode ser gravado/apagado pelo próprio usuário
 *   - documentos de unidade (`companies/<n>/units/<n>/documents/...`) e anexos de
 *     orçamento (`companies/<n>/orders/<n>/budgets/<n>/...`) só podem ser criados
 *     e lidos: não são apagados nem sobrescritos. Exceção: anexos de orçamento
 *     EXCLUÍDO no banco podem ir para a lixeira (POST /trash).
 *   (Restrição por empresa em `companies/<id>/` fica para uma 2ª etapa:
 *    prestadores trabalham em ativos de empresas clientes.)
 */

// ── Tipos mínimos do runtime (evita dependência de @cloudflare/workers-types) ──
interface R2HttpMetadata {
    contentType?: string;
    contentEncoding?: string;
    cacheControl?: string;
}
interface R2ObjectBody {
    body: ReadableStream;
    httpMetadata?: R2HttpMetadata;
    size: number;
    httpEtag: string;
    arrayBuffer(): Promise<ArrayBuffer>;
}
interface R2Bucket {
    head(key: string): Promise<unknown | null>;
    get(key: string): Promise<R2ObjectBody | null>;
    put(key: string, value: ReadableStream | ArrayBuffer | null, options?: { httpMetadata?: R2HttpMetadata; customMetadata?: Record<string, string> }): Promise<unknown>;
    delete(keys: string | string[]): Promise<void>;
    list(options: { prefix: string; cursor?: string }): Promise<{ objects: { key: string; uploaded: Date }[]; truncated: boolean; cursor?: string }>;
}

export interface Env {
    BUCKET: R2Bucket;
    /** Fotos da Comunidade. Nunca dar domínio próprio nem r2.dev a este bucket. */
    PRIVATE_BUCKET: R2Bucket;
    SUPABASE_URL: string;
    /** Chave anon (pública) — o gateway do Supabase exige o header apikey. */
    SUPABASE_ANON_KEY: string;
    /** Origens permitidas (CORS), separadas por vírgula. */
    ALLOWED_ORIGINS: string;
    /** Tamanho máximo de upload em MB (padrão 25). */
    MAX_UPLOAD_MB?: string;
}

const CACHE_CONTROL = 'public, max-age=31536000, immutable';

// ── Autenticação (cache curto por isolate para não validar a cada arquivo) ──
interface AuthUser {
    uuid: string;
    userId: string | null; // public.users.id
}
const authCache = new Map<string, { user: AuthUser; expiresAt: number }>();
const AUTH_TTL_MS = 60_000;

class HttpError extends Error {
    constructor(public status: number, message: string) {
        super(message);
    }
}

async function authenticate(request: Request, env: Env): Promise<AuthUser> {
    const header = request.headers.get('Authorization') || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) throw new HttpError(401, 'Login necessário');

    const cached = authCache.get(token);
    if (cached && cached.expiresAt > Date.now()) return cached.user;

    const base = env.SUPABASE_URL.replace(/\/+$/, '');
    const headers = { Authorization: `Bearer ${token}`, apikey: env.SUPABASE_ANON_KEY };

    // Supabase auto-hospedado: valida o token no próprio GoTrue (sem segredo JWT aqui).
    const authRes = await fetch(`${base}/auth/v1/user`, { headers });
    if (!authRes.ok) throw new HttpError(401, 'Sessão inválida ou expirada');
    const authUser = (await authRes.json()) as { id?: string };
    if (!authUser?.id) throw new HttpError(401, 'Sessão inválida');

    // users.id (bigint) do usuário logado — necessário para users/<id>/...
    let userId: string | null = null;
    const userRes = await fetch(
        `${base}/rest/v1/users?uuid=eq.${encodeURIComponent(authUser.id)}&select=id&limit=1`,
        { headers }
    );
    if (userRes.ok) {
        const rows = (await userRes.json()) as Array<{ id: number | string }>;
        if (rows?.[0]?.id != null) userId = String(rows[0].id);
    }

    const user: AuthUser = { uuid: authUser.id, userId };
    if (authCache.size > 500) authCache.clear();
    authCache.set(token, { user, expiresAt: Date.now() + AUTH_TTL_MS });
    return user;
}

// ── Validação de caminho ─────────────────────────────────────────────────────
const KEY_PREFIX = /^(companies|users|clients|units_assets_tags|signatures\/visits|materials\/invoices|checklist)\/(\d+)\/./;

function validateKey(key: string): { scope: string; ownerId: string } {
    if (
        !key ||
        key.length > 512 ||
        key.startsWith('/') ||
        key.includes('//') ||
        key.split('/').some(part => part === '..' || part === '.') ||
        /[\u0000-\u001f\u007f\\]/.test(key)
    ) {
        throw new HttpError(400, 'Caminho inválido');
    }
    const match = KEY_PREFIX.exec(key);
    if (!match) throw new HttpError(403, 'Caminho fora das áreas permitidas');
    return { scope: match[1], ownerId: match[2] };
}

function assertCanWrite(key: string, user: AuthUser) {
    const { scope, ownerId } = validateKey(key);
    if (scope === 'users' && ownerId !== user.userId) {
        throw new HttpError(403, 'Sem permissão para alterar arquivos de outro usuário');
    }
}

// Documentos de unidade e anexos de orçamento: quem pode incluir e excluir é
// decidido no banco; aqui o arquivo fica imutável para a regra não ser
// contornada pela API de arquivos.
const IMMUTABLE_DOCUMENT_KEY = /^companies\/\d+\/(units\/\d+\/documents|orders\/\d+\/budgets\/\d+)\//;

const isImmutableDocumentKey = (key: string): boolean => IMMUTABLE_DOCUMENT_KEY.test(key);

/** Pasta de anexo de orçamento: companies/<empresa>/orders/<OS>/budgets/<orçamento>/<arquivo>. */
const BUDGET_FILE_KEY = /^companies\/(\d+)\/orders\/(\d+)\/budgets\/(\d+)\/[^/]+$/;

/**
 * Anexo de orçamento só vai para a lixeira se o orçamento da pasta estiver
 * excluído no banco (fc_order_budget_files_trashable, com o token do usuário).
 */
async function isTrashableBudgetFile(key: string, request: Request, env: Env, cache: Map<string, boolean>): Promise<boolean> {
    const match = BUDGET_FILE_KEY.exec(key);
    if (!match) return false;
    const [, companyId, orderId, budgetId] = match;
    const folder = `${companyId}/${orderId}/${budgetId}`;
    const known = cache.get(folder);
    if (known !== undefined) return known;
    const res = await fetch(`${env.SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/rpc/fc_order_budget_files_trashable`, {
        method: 'POST',
        headers: {
            Authorization: request.headers.get('Authorization') || '',
            apikey: env.SUPABASE_ANON_KEY,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ p_budget_id: Number(budgetId), p_order_id: Number(orderId), p_company_id: Number(companyId) }),
    });
    const allowed = res.ok && (await res.json().catch(() => false)) === true;
    cache.set(folder, allowed);
    return allowed;
}

async function assertCanOverwrite(key: string, env: Env): Promise<void> {
    if (isImmutableDocumentKey(key) && (await env.BUCKET.head(key))) {
        throw new HttpError(409, 'Documento já existe');
    }
}

function keyFromPath(pathname: string, route = '/objects/'): string {
    const raw = pathname.slice(route.length);
    try {
        return raw.split('/').map(decodeURIComponent).join('/');
    } catch {
        throw new HttpError(400, 'Caminho inválido');
    }
}

// ── Fotos da Comunidade (bucket privado) ─────────────────────────────────────
const PRIVATE_KEY = /^community\/(\d+)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg|png)$/;
const PRIVATE_TYPES: Record<string, string> = { webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png' };
const PRIVATE_CACHE_CONTROL = 'private, no-store';

function assertUploadSize(request: Request, env: Env) {
    const maxBytes = Number(env.MAX_UPLOAD_MB || '25') * 1024 * 1024;
    const length = Number(request.headers.get('Content-Length') || '0');
    if (!length) throw new HttpError(411, 'Content-Length obrigatório');
    if (length > maxBytes) throw new HttpError(413, `Arquivo maior que ${env.MAX_UPLOAD_MB || '25'} MB`);
}

async function handlePrivateUpload(request: Request, env: Env, key: string, user: AuthUser) {
    const match = PRIVATE_KEY.exec(key);
    if (!match || match[1] !== user.userId) throw new HttpError(403, 'Caminho fora das áreas permitidas');
    const contentType = PRIVATE_TYPES[match[2]];
    if (request.headers.get('Content-Type') !== contentType) throw new HttpError(415, 'Envie uma foto');
    assertUploadSize(request, env);
    if (await env.PRIVATE_BUCKET.head(key)) throw new HttpError(409, 'Foto já existe');
    await env.PRIVATE_BUCKET.put(key, request.body, { httpMetadata: { contentType, cacheControl: PRIVATE_CACHE_CONTROL } });
    return { path: key };
}

/**
 * Consulta o banco a cada foto, sem cache: excluir a publicação ou bloquear a pessoa vale na hora.
 * Negada e inexistente têm a mesma resposta, para não revelar que a foto existe.
 */
async function handlePrivateDownload(request: Request, env: Env, key: string, cors: Record<string, string>) {
    const notFound = new HttpError(404, 'Arquivo não encontrado');
    const match = PRIVATE_KEY.exec(key);
    if (!match) throw notFound;
    const res = await fetch(`${env.SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/rpc/fn_community_photo_can_view`, {
        method: 'POST',
        headers: {
            Authorization: request.headers.get('Authorization') || '',
            apikey: env.SUPABASE_ANON_KEY,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ p_path: key }),
    });
    if (!res.ok || (await res.json().catch(() => false)) !== true) throw notFound;
    const object = await env.PRIVATE_BUCKET.get(key);
    if (!object) throw notFound;
    return new Response(object.body, {
        headers: {
            'Content-Type': PRIVATE_TYPES[match[2]],
            'Cache-Control': PRIVATE_CACHE_CONTROL,
            'X-Content-Type-Options': 'nosniff',
            ...cors,
        },
    });
}

// ── Limpeza diária das fotos da Comunidade ───────────────────────────────────
/** O banco repete este prazo para as publicações excluídas (fn_community_photos_to_purge, migration 20261313). */
const PURGE_AFTER_MS = 30 * 86_400_000;
/** Limita o estrago se o banco responder errado (ex.: restaurado de um backup antigo). */
const MAX_PURGE_PER_RUN = 200;

/**
 * Apaga de vez as fotos de publicações excluídas e as enviadas que nunca foram publicadas. Quem decide é o
 * banco, com os caminhos na mão; qualquer resposta estranha interrompe sem apagar, e a execução aparece como falha.
 */
async function purgeCommunityPhotos(env: Env): Promise<void> {
    let purged = 0;
    let cursor: string | undefined;
    do {
        const page = await env.PRIVATE_BUCKET.list({ prefix: 'community/', cursor });
        const old = page.objects.filter(o => PRIVATE_KEY.test(o.key) && o.uploaded.getTime() < Date.now() - PURGE_AFTER_MS).map(o => o.key);
        if (old.length) {
            const res = await fetch(`${env.SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/rpc/fn_community_photos_to_purge`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`, apikey: env.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
                body: JSON.stringify({ p_paths: old }),
            });
            if (!res.ok) throw new Error(`Limpeza da Comunidade: o banco respondeu HTTP ${res.status}`);
            const answer: unknown = await res.json();
            if (!Array.isArray(answer)) throw new Error('Limpeza da Comunidade: resposta inesperada do banco');
            const keys = old.filter(key => answer.includes(key)).slice(0, MAX_PURGE_PER_RUN - purged);
            if (keys.length) await env.PRIVATE_BUCKET.delete(keys);
            purged += keys.length;
        }
        cursor = page.truncated ? page.cursor : undefined;
    } while (cursor && purged < MAX_PURGE_PER_RUN);
    console.log(`[siges-files] limpeza da Comunidade: ${purged} foto(s) apagada(s)`);
}

// ── CORS ─────────────────────────────────────────────────────────────────────
function corsHeaders(request: Request, env: Env): Record<string, string> {
    const origin = request.headers.get('Origin') || '';
    const allowed = env.ALLOWED_ORIGINS.split(',').map(o => o.trim()).filter(Boolean);
    if (!origin || !allowed.includes(origin)) return {};
    return {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET, PUT, DELETE, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-File-Encoding',
        'Access-Control-Max-Age': '86400',
        Vary: 'Origin',
    };
}

const json = (body: unknown, status: number, extra: Record<string, string>) =>
    new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json', ...extra },
    });

// ── Handlers ─────────────────────────────────────────────────────────────────
async function handleUpload(request: Request, env: Env, key: string, user: AuthUser) {
    assertCanWrite(key, user);
    assertUploadSize(request, env);
    await assertCanOverwrite(key, env);

    // Encoding do arquivo vem em header próprio: um Content-Encoding no request
    // seria interpretado pela borda da Cloudflare como compressão do transporte.
    const encoding = request.headers.get('X-File-Encoding');
    await env.BUCKET.put(key, request.body, {
        httpMetadata: {
            contentType: request.headers.get('Content-Type') || 'application/octet-stream',
            ...(encoding === 'gzip' ? { contentEncoding: 'gzip' } : {}),
            cacheControl: CACHE_CONTROL,
        },
    });
    return { path: key };
}

async function handleDownload(env: Env, key: string, cors: Record<string, string>) {
    validateKey(key);
    const object = await env.BUCKET.get(key);
    if (!object) return json({ error: 'Arquivo não encontrado' }, 404, cors);
    // Devolve os bytes como estão (o app descomprime gzip — ver r2Service.downloadFile)
    // e informa o encoding em header próprio para a borda não reprocessar.
    return new Response(object.body, {
        headers: {
            'Content-Type': object.httpMetadata?.contentType || 'application/octet-stream',
            'X-File-Encoding': object.httpMetadata?.contentEncoding || '',
            'Cache-Control': 'private, no-store',
            'Access-Control-Expose-Headers': 'X-File-Encoding',
            ...cors,
        },
    });
}

async function handleCopy(request: Request, env: Env, user: AuthUser) {
    const body = (await request.json().catch(() => null)) as { src?: string; dest?: string } | null;
    if (!body?.src || !body?.dest) throw new HttpError(400, 'Informe src e dest');
    validateKey(body.src);
    assertCanWrite(body.dest, user);
    await assertCanOverwrite(body.dest, env);
    const source = await env.BUCKET.get(body.src);
    if (!source) throw new HttpError(404, 'Arquivo de origem não encontrado');
    await env.BUCKET.put(body.dest, await source.arrayBuffer(), {
        httpMetadata: { ...source.httpMetadata, cacheControl: CACHE_CONTROL },
    });
    return { path: body.dest };
}

/** Prefixo da lixeira: fora de KEY_PREFIX, então nenhuma outra rota alcança. */
export const TRASH_PREFIX = 'trash/';
const MAX_TRASH_KEYS = 30;

/**
 * Move arquivos para trash/<caminho> (cópia + exclusão do original). Mesmas
 * permissões da exclusão. Arquivo que já não existe é ignorado.
 * Uma regra de ciclo de vida do bucket no prefixo trash/ esvazia a lixeira.
 */
async function handleTrash(request: Request, env: Env, user: AuthUser) {
    const body = (await request.json().catch(() => null)) as { keys?: unknown } | null;
    const keys = Array.isArray(body?.keys) ? body!.keys.filter((k): k is string => typeof k === 'string') : [];
    if (keys.length === 0) throw new HttpError(400, 'Informe keys');
    if (keys.length > MAX_TRASH_KEYS) throw new HttpError(400, `No máximo ${MAX_TRASH_KEYS} arquivos por vez`);
    const budgetChecks = new Map<string, boolean>();
    for (const key of keys) {
        assertCanWrite(key, user);
        if (isImmutableDocumentKey(key) && !(await isTrashableBudgetFile(key, request, env, budgetChecks))) {
            throw new HttpError(403, 'Este documento não pode ser apagado');
        }
    }

    const moved: string[] = [];
    const missing: string[] = [];
    for (const key of keys) {
        const source = await env.BUCKET.get(key);
        if (!source) { missing.push(key); continue; }
        await env.BUCKET.put(`${TRASH_PREFIX}${key}`, await source.arrayBuffer(), {
            httpMetadata: source.httpMetadata,
            customMetadata: { trashedAt: new Date().toISOString(), trashedBy: user.userId || user.uuid },
        });
        await env.BUCKET.delete(key);
        moved.push(key);
    }
    return { moved, missing };
}

export default {
    /** Cron do wrangler.toml. */
    async scheduled(_controller: unknown, env: Env): Promise<void> {
        await purgeCommunityPhotos(env);
    },

    async fetch(request: Request, env: Env): Promise<Response> {
        const cors = corsHeaders(request, env);
        if (request.method === 'OPTIONS') {
            return new Response(null, { status: Object.keys(cors).length ? 204 : 403, headers: cors });
        }

        try {
            const url = new URL(request.url);
            const user = await authenticate(request, env);

            if (url.pathname === '/copy' && request.method === 'POST') {
                return json(await handleCopy(request, env, user), 200, cors);
            }
            if (url.pathname === '/trash' && request.method === 'POST') {
                return json(await handleTrash(request, env, user), 200, cors);
            }
            if (url.pathname.startsWith('/private/')) {
                const key = keyFromPath(url.pathname, '/private/');
                if (request.method === 'PUT') return json(await handlePrivateUpload(request, env, key, user), 200, cors);
                if (request.method === 'GET') return await handlePrivateDownload(request, env, key, cors);
            }
            if (url.pathname.startsWith('/objects/')) {
                const key = keyFromPath(url.pathname);
                if (request.method === 'PUT') return json(await handleUpload(request, env, key, user), 200, cors);
                if (request.method === 'GET') return await handleDownload(env, key, cors);
                if (request.method === 'DELETE') {
                    assertCanWrite(key, user);
                    if (isImmutableDocumentKey(key)) throw new HttpError(403, 'Este documento não pode ser apagado');
                    await env.BUCKET.delete(key);
                    return json({ ok: true }, 200, cors);
                }
            }
            return json({ error: 'Rota não encontrada' }, 404, cors);
        } catch (error) {
            const status = error instanceof HttpError ? error.status : 500;
            const message = error instanceof HttpError ? error.message : 'Erro interno';
            if (status === 500) console.error('[siges-files]', error);
            return json({ error: message }, status, cors);
        }
    },
};
