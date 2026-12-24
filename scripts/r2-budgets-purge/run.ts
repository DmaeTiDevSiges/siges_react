/**
 * Apaga do R2 todos os anexos de orçamento (companies/<n>/orders/<n>/budgets/<n>/...,
 * e as cópias em trash/). Par do dev/supabase/purge_orders_budgets.sql.
 * A exclusão é DEFINITIVA (não passa pela lixeira).
 *
 * Uso (na raiz do projeto):
 *   npm run r2:purge-budgets               # só relatório (padrão)
 *   npm run r2:purge-budgets -- --apply    # apaga (pede confirmação)
 *
 * Variáveis (lidas de .env.local / .env): CLOUDFLARE_API_TOKEN (com
 * "Workers R2 Storage: Edit"), CLOUDFLARE_ACCOUNT_ID, R2_BUCKET (padrão "siges").
 *
 * Saída: scripts/r2-budgets-purge/out/<data>/ com a lista encontrada e, com
 * --apply, o resultado (apagados e falhas).
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import dotenv from 'dotenv';
import { isBudgetFile, LIST_PREFIXES } from './core.ts';

const root = process.cwd();
const here = path.join(root, 'scripts', 'r2-budgets-purge');
if (!fs.existsSync(path.join(here, 'core.ts'))) {
    console.error('Rode a partir da raiz do projeto: npm run r2:purge-budgets');
    process.exit(1);
}
dotenv.config({ path: path.join(root, '.env.local') });
dotenv.config({ path: path.join(root, '.env') });

const APPLY = process.argv.includes('--apply');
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

async function cf(method: string, pathAndQuery: string): Promise<Response> {
    for (let attempt = 1; ; attempt++) {
        const res = await fetch(`${CF_BASE}${pathAndQuery}`, { method, headers: { Authorization: `Bearer ${CF_TOKEN}` } });
        if ((res.status === 429 || res.status >= 500) && attempt < 8) {
            const retryAfter = Number(res.headers.get('retry-after'));
            const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : Math.min(60_000, 2000 * 2 ** (attempt - 1));
            await new Promise(r => setTimeout(r, waitMs));
            continue;
        }
        return res;
    }
}

interface Obj { key: string; size: number; lastModified: string }

async function listPrefix(prefix: string): Promise<Obj[]> {
    const all: Obj[] = [];
    let cursor: string | undefined;
    do {
        const qs = new URLSearchParams({ per_page: '1000', prefix, ...(cursor ? { cursor } : {}) });
        const res = await cf('GET', `?${qs}`);
        if (!res.ok) throw new Error(`Listagem de ${prefix} falhou: HTTP ${res.status} ${await res.text()}`);
        const body = await res.json() as any;
        for (const o of body.result || []) all.push({ key: o.key, size: Number(o.size) || 0, lastModified: o.last_modified });
        cursor = body.result_info?.is_truncated ? body.result_info.cursor : undefined;
        process.stdout.write(`\r  ${prefix}: ${all.length} objetos listados...`);
    } while (cursor);
    process.stdout.write('\n');
    return all;
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const outDir = path.join(here, 'out', stamp);
fs.mkdirSync(outDir, { recursive: true });

console.log(`1/2 Listando o bucket ${BUCKET}...`);
const found: Obj[] = [];
for (const prefix of LIST_PREFIXES) {
    found.push(...(await listPrefix(prefix)).filter(o => isBudgetFile(o.key)));
}
const totalMb = found.reduce((t, o) => t + o.size, 0) / 1024 / 1024;
fs.writeFileSync(path.join(outDir, 'anexos-orcamento.txt'), found.map(o => `${o.key}\t${o.size}\t${o.lastModified}`).join('\n') + '\n');
console.log(`  ${found.length} anexo(s) de orçamento (${totalMb.toFixed(2)} MB). Lista em ${path.relative(root, outDir)}/anexos-orcamento.txt`);

if (found.length === 0) { console.log('Nada a apagar.'); process.exit(0); }
if (!APPLY) {
    console.log('\nNada foi apagado (modo relatório). Confira a lista e rode de novo com --apply.');
    process.exit(0);
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const answer = await new Promise<string>(r => rl.question(`\nApagar DEFINITIVAMENTE ${found.length} arquivo(s)? Digite APAGAR para confirmar: `, r));
rl.close();
if (answer.trim() !== 'APAGAR') { console.log('Cancelado. Nada foi apagado.'); process.exit(0); }

console.log('2/2 Apagando...');
const deleted: string[] = [];
const failed: { key: string; error: string }[] = [];
for (const obj of found) {
    try {
        const res = await cf('DELETE', `/${encKey(obj.key)}`);
        if (!res.ok && res.status !== 404) throw new Error(`HTTP ${res.status} ${await res.text()}`);
        deleted.push(obj.key);
    } catch (e: any) {
        failed.push({ key: obj.key, error: String(e?.message || e) });
    }
    process.stdout.write(`\r  ${deleted.length + failed.length}/${found.length}`);
}
process.stdout.write('\n');
fs.writeFileSync(path.join(outDir, 'resultado.json'), JSON.stringify({ apagados: deleted, falhas: failed }, null, 2));
console.log(`Apagados: ${deleted.length}. Falhas: ${failed.length}. Detalhes em ${path.relative(root, outDir)}/resultado.json`);
if (failed.length > 0) process.exit(1);
