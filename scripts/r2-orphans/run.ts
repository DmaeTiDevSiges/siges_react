/**
 * Encontra arquivos do R2 que o SIGES não referencia mais e (com --apply) os
 * move para a lixeira trash/<caminho> — de onde a regra "esvaziar-lixeira" do
 * bucket apaga após 60 dias. Nada é apagado em definitivo por este script.
 *
 * Uso (na raiz do projeto):
 *   npm run r2:orphans                     # só relatório (padrão)
 *   npm run r2:orphans -- --apply          # move os órfãos para trash/
 *
 * Opções:
 *   --min-age-days=30        ignora arquivos mais novos (uploads em andamento / fila offline)
 *   --include-unknown-areas  também avalia pastas antigas fora das áreas atuais
 *                            (orders_visits_assets/, settings/, arquivos soltos na raiz)
 *   --limit=N                move no máximo N arquivos nesta execução
 *   --concurrency=N          arquivos movidos ao mesmo tempo (padrão 3; a API limita o ritmo)
 *   --force                  aplica mesmo se os órfãos passarem de 50% (trava de segurança)
 *   --exclude=<regex>        deixa de fora os órfãos cujo caminho casa com a expressão
 *                            (pode repetir). Ex.: fotos de disponibilidade da migração:
 *                            --exclude='^companies/\d+/units/\d+/assets_available/\d+/'
 *   --from-dump=<arquivo>    lê as referências de um backup em vez do banco: .dump no
 *                            formato custom (precisa do pg_restore instalado) ou SQL em
 *                            texto. Arquivos enviados depois do backup não estão nele:
 *                            o mínimo de idade passa a contar a partir da data do backup.
 *
 * Variáveis (lidas de .env.local / .env):
 *   R2_ORPHANS_DB_URL      — banco, de preferência o usuário somente leitura claude_ro
 *                            pelo túnel SSH (docs/SUPABASE_MCP_LEITURA.md):
 *                            postgresql://claude_ro:<senha>@localhost:55432/postgres
 *                            (sem ela, usa SUPABASE_DB_URL ou SUPABASE_DB_HOST/PORT/NAME/USER/PASSWORD)
 *   CLOUDFLARE_API_TOKEN   — token com "Workers R2 Storage: Edit"
 *   CLOUDFLARE_ACCOUNT_ID
 *   R2_BUCKET              — padrão "siges"
 *
 * Saída: relatório em scripts/r2-orphans/out/<data>/ (resumo, lista de órfãos
 * e colunas lidas). Com --apply, a lista do que foi movido também vai para
 * trash/_relatorios/orfaos-<data>.json no bucket, para restaurar se preciso.
 */
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import pg from 'pg';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import {
    classify, extractFileNames, summarize, FILE_COLUMN, IGNORED_TABLE, TRASH_PREFIX, DumpReferenceCollector,
    type BucketObject,
} from './core.ts';

// Roda empacotado (esbuild) a partir da raiz do projeto: caminhos pelo cwd.
const root = process.cwd();
const here = path.join(root, 'scripts', 'r2-orphans');
if (!fs.existsSync(path.join(here, 'core.ts'))) {
    console.error('Rode a partir da raiz do projeto: npm run r2:orphans');
    process.exit(1);
}
dotenv.config({ path: path.join(root, '.env.local') });
dotenv.config({ path: path.join(root, '.env') });

// ── Argumentos ───────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const opt = (name: string, def: number) => {
    const a = args.find(x => x.startsWith(`--${name}=`));
    return a ? Number(a.split('=')[1]) : def;
};
const APPLY = flag('apply');
const FORCE = flag('force');
const INCLUDE_UNKNOWN = flag('include-unknown-areas');
const MIN_AGE_DAYS = opt('min-age-days', 30);
const LIMIT = opt('limit', Infinity);
const EXCLUDES = args.filter(x => x.startsWith('--exclude=')).map(x => new RegExp(x.slice('--exclude='.length)));
const FROM_DUMP = (() => {
    const a = args.find(x => x.startsWith('--from-dump='));
    return a ? path.resolve(a.slice('--from-dump='.length).replace(/^~(?=\/)/, process.env.HOME || '~')) : null;
})();

const need = (name: string): string => {
    const v = process.env[name];
    if (!v) { console.error(`Falta a variável ${name} (em .env.local).`); process.exit(1); }
    return v;
};
const CF_TOKEN = need('CLOUDFLARE_API_TOKEN');
const CF_ACCOUNT = need('CLOUDFLARE_ACCOUNT_ID');
const BUCKET = process.env.R2_BUCKET || 'siges';
const CF_BASE = `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT}/r2/buckets/${BUCKET}/objects`;
const encKey = (key: string) => key.split('/').map(encodeURIComponent).join('/');

async function cf(method: string, pathAndQuery: string, init: { body?: BodyInit; headers?: Record<string, string> } = {}): Promise<Response> {
    for (let attempt = 1; ; attempt++) {
        const res = await fetch(`${CF_BASE}${pathAndQuery}`, {
            method,
            body: init.body,
            headers: { Authorization: `Bearer ${CF_TOKEN}`, ...(init.headers || {}) },
        });
        if ((res.status === 429 || res.status >= 500) && attempt < 8) {
            // Respeita o Retry-After da Cloudflare; senão espera cada vez mais (até 1 min).
            const retryAfter = Number(res.headers.get('retry-after'));
            const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : Math.min(60_000, 2000 * 2 ** (attempt - 1));
            await new Promise(r => setTimeout(r, waitMs));
            continue;
        }
        return res;
    }
}

// ── 1. Banco: nomes de arquivo citados nas colunas de arquivo ────────────────
async function loadReferencedNames(): Promise<{ names: Set<string>; columns: string[] }> {
    const url = process.env.R2_ORPHANS_DB_URL || process.env.SUPABASE_DB_URL;
    const client = url
        ? new pg.Client({ connectionString: url })
        : new pg.Client({
            host: need('SUPABASE_DB_HOST'),
            port: Number(process.env.SUPABASE_DB_PORT || 5432),
            database: process.env.SUPABASE_DB_NAME || 'postgres',
            user: process.env.SUPABASE_DB_USER || 'postgres',
            password: need('SUPABASE_DB_PASSWORD'),
        });
    await client.connect();
    try {
        await client.query('SET default_transaction_read_only = on');
        const { rows } = await client.query(`
            SELECT c.table_name, c.column_name
              FROM information_schema.columns c
              JOIN information_schema.tables t
                ON t.table_schema = c.table_schema AND t.table_name = c.table_name
             WHERE c.table_schema = 'public'
               AND t.table_type = 'BASE TABLE'
               AND (c.data_type IN ('text', 'character varying', 'jsonb', 'json')
                    OR (c.data_type = 'ARRAY' AND c.udt_name IN ('_text', '_varchar')))
             ORDER BY 1, 2`);
        const columns = rows.filter(r => FILE_COLUMN.test(r.column_name) && !IGNORED_TABLE.test(r.table_name));
        const names = new Set<string>();
        for (const { table_name, column_name } of columns) {
            const q = `SELECT DISTINCT ${pg.escapeIdentifier(column_name)}::text AS v FROM public.${pg.escapeIdentifier(table_name)} WHERE ${pg.escapeIdentifier(column_name)} IS NOT NULL`;
            const res = await client.query(q);
            for (const r of res.rows) extractFileNames(r.v, names);
        }
        return { names, columns: columns.map(c => `${c.table_name}.${c.column_name}`) };
    } finally {
        await client.end();
    }
}

// ── 1b. Backup: mesmas colunas, lidas do dump ────────────────────────────────
async function loadReferencedNamesFromDump(file: string): Promise<{ names: Set<string>; columns: string[]; dumpDate: Date }> {
    if (!fs.existsSync(file)) { console.error(`Arquivo não encontrado: ${file}`); process.exit(1); }
    const head = Buffer.alloc(5);
    const fd = fs.openSync(file, 'r');
    fs.readSync(fd, head, 0, 5, 0);
    fs.closeSync(fd);
    const isCustom = head.toString('latin1') === 'PGDMP';

    let input: NodeJS.ReadableStream;
    let done: Promise<void> = Promise.resolve();
    if (isCustom) {
        // pg_restore sem banco: só converte os dados para texto (COPY ... FROM stdin).
        const child = spawn('pg_restore', ['--data-only', '--schema=public', '--file=-', file], { stdio: ['ignore', 'pipe', 'pipe'] });
        let stderr = '';
        child.stderr.on('data', d => { stderr += d; });
        done = new Promise((resolve, reject) => {
            child.on('error', e => reject((e as NodeJS.ErrnoException).code === 'ENOENT'
                ? new Error('pg_restore não encontrado. Instale com: sudo apt install postgresql-client')
                : e));
            child.on('close', code => (code === 0 ? resolve() : reject(new Error(`pg_restore saiu com código ${code}: ${stderr.slice(0, 500)}`))));
        });
        input = child.stdout;
    } else {
        input = fs.createReadStream(file);
    }

    const collector = new DumpReferenceCollector();
    const rl = readline.createInterface({ input, crlfDelay: Infinity });
    for await (const line of rl) collector.feed(line);
    await done;

    // Data do backup: a do nome do arquivo (…_2026-12-20_01-42-23), senão a de modificação.
    const m = /(\d{4}-\d{2}-\d{2})[_T](\d{2})-(\d{2})-(\d{2})/.exec(path.basename(file));
    const dumpDate = m ? new Date(`${m[1]}T${m[2]}:${m[3]}:${m[4]}Z`) : fs.statSync(file).mtime;
    return { names: collector.names, columns: collector.readColumns, dumpDate };
}

// ── 2. Bucket: todos os objetos ──────────────────────────────────────────────
async function listBucket(): Promise<BucketObject[]> {
    const all: BucketObject[] = [];
    let cursor: string | undefined;
    do {
        const qs = new URLSearchParams({ per_page: '1000', ...(cursor ? { cursor } : {}) });
        const res = await cf('GET', `?${qs}`);
        if (!res.ok) throw new Error(`Listagem do bucket falhou: HTTP ${res.status} ${await res.text()}`);
        const body = await res.json() as any;
        for (const o of body.result || []) all.push({ key: o.key, size: Number(o.size) || 0, lastModified: o.last_modified });
        cursor = body.result_info?.is_truncated ? body.result_info.cursor : undefined;
        process.stdout.write(`\r  ${all.length} objetos listados...`);
    } while (cursor);
    process.stdout.write('\n');
    return all;
}

// ── 3. Mover para a lixeira (copia, confere, apaga o original) ───────────────
async function moveToTrash(key: string): Promise<void> {
    const src = await cf('GET', `/${encKey(key)}`);
    if (src.status === 404) return; // já não existe
    if (!src.ok) throw new Error(`leitura HTTP ${src.status}`);
    const bytes = new Uint8Array(await src.arrayBuffer());
    const put = await cf('PUT', `/${encKey(TRASH_PREFIX + key)}`, {
        body: bytes,
        headers: { 'Content-Type': src.headers.get('content-type') || 'application/octet-stream' },
    });
    if (!put.ok) throw new Error(`cópia para a lixeira HTTP ${put.status}`);
    const del = await cf('DELETE', `/${encKey(key)}`);
    if (!del.ok && del.status !== 404) throw new Error(`exclusão do original HTTP ${del.status}`);
}

// ── Execução ─────────────────────────────────────────────────────────────────
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const outDir = path.join(here, 'out', stamp);
fs.mkdirSync(outDir, { recursive: true });

let names: Set<string>;
let columns: string[];
let minAgeDays = MIN_AGE_DAYS;
if (FROM_DUMP) {
    console.log(`1/3 Lendo referências do backup ${path.basename(FROM_DUMP)}...`);
    const r = await loadReferencedNamesFromDump(FROM_DUMP);
    ({ names, columns } = r);
    // Arquivo enviado depois do backup não aparece nele: só avalia o que é
    // mais velho que o backup (com a mesma folga de MIN_AGE_DAYS antes dele).
    const backupAgeDays = (Date.now() - r.dumpDate.getTime()) / 86_400_000;
    minAgeDays = Math.max(MIN_AGE_DAYS, backupAgeDays + MIN_AGE_DAYS);
    console.log(`  Backup de ${r.dumpDate.toISOString()}; só entram arquivos com mais de ${minAgeDays.toFixed(1)} dias.`);
} else {
    console.log('1/3 Lendo referências no banco...');
    ({ names, columns } = await loadReferencedNames());
}
console.log(`  ${columns.length} colunas lidas, ${names.size} nomes de arquivo citados.`);
if (names.size < 100) {
    console.error('Poucas referências encontradas no banco — algo está errado na leitura. Nada foi feito.');
    process.exit(1);
}

console.log('2/3 Listando o bucket...');
const objects = await listBucket();

const result = classify(objects, names, { now: new Date(), minAgeDays, includeUnknownAreas: INCLUDE_UNKNOWN });
const excluded = result.orphans.filter(o => EXCLUDES.some(re => re.test(o.key)));
if (excluded.length) result.orphans = result.orphans.filter(o => !EXCLUDES.some(re => re.test(o.key)));
const evaluated = result.orphans.length + result.referenced.length;
const share = evaluated ? result.orphans.length / evaluated : 0;
const mb = (list: BucketObject[]) => Math.round(list.reduce((a, o) => a + o.size, 0) / 1048576);

const report = {
    geradoEm: new Date().toISOString(),
    opcoes: { apply: APPLY, fonte: FROM_DUMP ? path.basename(FROM_DUMP) : 'banco', minAgeDays: Math.round(minAgeDays * 10) / 10, includeUnknownAreas: INCLUDE_UNKNOWN, limit: Number.isFinite(LIMIT) ? LIMIT : null },
    totalObjetos: objects.length,
    orfaos: { quantidade: result.orphans.length, mb: mb(result.orphans), porPasta: summarize(result.orphans) },
    referenciados: { quantidade: result.referenced.length, mb: mb(result.referenced) },
    ignorados: Object.fromEntries(
        ([...Object.entries(result.skipped), ['excluded', excluded]] as Array<[string, BucketObject[]]>)
            .map(([k, v]) => [k, { quantidade: v.length, mb: mb(v) }]),
    ) as Record<string, { quantidade: number; mb: number }>,
    exclusoes: EXCLUDES.map(re => re.source),
    pastasForaDasAreasAtuais: summarize(result.skipped['unknown-area']),
};
fs.writeFileSync(path.join(outDir, 'resumo.json'), JSON.stringify(report, null, 2));
fs.writeFileSync(path.join(outDir, 'orfaos.txt'), result.orphans.map(o => `${o.lastModified}\t${o.size}\t${o.key}`).join('\n') + '\n');
fs.writeFileSync(path.join(outDir, 'colunas-lidas.txt'), columns.join('\n') + '\n');

console.log('\nResumo');
console.log(`  Objetos no bucket:      ${objects.length}`);
console.log(`  Referenciados:          ${result.referenced.length} (${report.referenciados.mb} MB)`);
console.log(`  ÓRFÃOS:                 ${result.orphans.length} (${report.orfaos.mb} MB) — ${(share * 100).toFixed(1)}% dos avaliados`);
for (const [k, v] of Object.entries(report.ignorados)) console.log(`  Ignorados (${k}):`.padEnd(26) + `${v.quantidade} (${v.mb} MB)`);
console.log('\n  Órfãos por pasta:');
for (const g of report.orfaos.porPasta) console.log(`    ${g.group.padEnd(32)} ${String(g.count).padStart(7)}  ${g.mb} MB`);
console.log(`\nRelatório em ${path.relative(root, outDir)}/`);

if (!APPLY) {
    console.log('\nNada foi movido (modo relatório). Confira orfaos.txt e rode de novo com --apply.');
    process.exit(0);
}
if (share > 0.5 && !FORCE) {
    console.error('\nMais de 50% dos arquivos avaliados seriam movidos: parece errado. Revise o relatório; para seguir mesmo assim use --force.');
    process.exit(1);
}

console.log('\n3/3 Movendo para trash/...');
const toMove = result.orphans.slice(0, Number.isFinite(LIMIT) ? LIMIT : undefined);
const moved: string[] = [];
const failed: Array<{ key: string; error: string }> = [];
const CONCURRENCY = opt('concurrency', 3);
let next = 0;
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (next < toMove.length) {
        const obj = toMove[next++];
        try {
            await moveToTrash(obj.key);
            moved.push(obj.key);
        } catch (e) {
            failed.push({ key: obj.key, error: e instanceof Error ? e.message : String(e) });
        }
        if ((moved.length + failed.length) % 50 === 0) process.stdout.write(`\r  ${moved.length + failed.length}/${toMove.length}`);
    }
}));
process.stdout.write('\n');

const manifest = JSON.stringify({ geradoEm: report.geradoEm, movidos: moved, falhas: failed }, null, 2);
fs.writeFileSync(path.join(outDir, 'movidos.json'), manifest);
const up = await cf('PUT', `/${encKey(`${TRASH_PREFIX}_relatorios/orfaos-${stamp}.json`)}`, {
    body: manifest, headers: { 'Content-Type': 'application/json' },
});
console.log(`Movidos: ${moved.length}. Falhas: ${failed.length}.`);
console.log(up.ok ? `Lista salva também em ${TRASH_PREFIX}_relatorios/orfaos-${stamp}.json no bucket.` : 'Aviso: não foi possível salvar a lista no bucket (está em movidos.json).');
console.log('Para restaurar um arquivo: copie trash/<caminho> de volta para <caminho> (antes de 60 dias).');
process.exit(failed.length ? 2 : 0);
