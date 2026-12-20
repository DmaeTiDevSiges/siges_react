/**
 * Arquivos órfãos no R2 — regras puras (sem rede/banco), testadas em core.test.ts.
 *
 * Um objeto do bucket é "referenciado" quando o NOME do arquivo (sem a pasta e
 * sem o sufixo de variante .thumb/.medium) aparece em alguma coluna de arquivo
 * do banco. Comparar pelo nome, e não pelo caminho inteiro, é de propósito:
 * o banco guarda pasta e nome em colunas separadas, às vezes URL completa,
 * às vezes listas em JSON. Nomes têm data + sufixo aleatório, então colisão
 * só faz o script MANTER arquivo a mais — nunca mover um que está em uso.
 */

export interface BucketObject {
    key: string;
    size: number;
    lastModified: string; // ISO
}

export type SkipReason = 'trash' | 'protected' | 'recent' | 'unknown-area' | 'placeholder';

export interface Classification {
    orphans: BucketObject[];
    referenced: BucketObject[];
    skipped: Record<SkipReason, BucketObject[]>;
}

export interface ClassifyOptions {
    now: Date;
    /** Arquivos mais novos que isso ficam de fora (upload em andamento/fila offline). */
    minAgeDays: number;
    /** Também considera pastas fora das áreas conhecidas (ex.: orders_visits_assets/, settings/). */
    includeUnknownAreas: boolean;
}

/** Áreas que o app grava hoje (mesmas do worker r2-files). */
export const KNOWN_AREA = /^(companies|users|clients|units_assets_tags|signatures\/visits|materials\/invoices|checklist)\/\d+\//;

/** Documentos de unidade e anexos de orçamento: imutáveis no worker; o script não mexe. */
export const PROTECTED = /^companies\/\d+\/(units\/\d+\/documents|orders\/\d+\/budgets\/\d+)\//;

export const TRASH_PREFIX = 'trash/';

/** `a.thumb.webp` / `a.medium.webp` → `a.webp`. */
export const stripVariant = (name: string): string => name.replace(/\.(thumb|medium)(\.[^./]+)$/, '$2');

export const fileNameOf = (key: string): string => key.slice(key.lastIndexOf('/') + 1);

/** Nome usado na comparação com o banco. */
export const refNameOf = (key: string): string => stripVariant(fileNameOf(key)).toLowerCase();

/** Trechos com cara de nome de arquivo (`algo.ext`) dentro de um texto qualquer. */
const FILE_TOKEN = /[^/\\\s,"'[\]{}?#=&|;:()<>]+\.[A-Za-z0-9]{2,5}(?=$|[/\\\s,"'[\]{}?#=&|;:()<>])/g;

/**
 * Nomes de arquivo citados num valor do banco (texto, URL, lista, JSON).
 * Devolve os nomes já normalizados por refNameOf.
 */
export function extractFileNames(value: unknown, out: Set<string> = new Set()): Set<string> {
    if (value == null) return out;
    if (Array.isArray(value)) {
        value.forEach(v => extractFileNames(v, out));
        return out;
    }
    if (typeof value === 'object') {
        Object.values(value as Record<string, unknown>).forEach(v => extractFileNames(v, out));
        return out;
    }
    const text = String(value);
    let decoded = text;
    try { decoded = decodeURIComponent(text); } catch { /* texto com % solto */ }
    for (const source of decoded === text ? [text] : [text, decoded]) {
        for (const m of source.match(FILE_TOKEN) || []) out.add(refNameOf(m));
        // Nome inteiro do último trecho do caminho (preserva nomes com espaço,
        // ex.: "Manual da bomba.pdf"); tira query e o "@formato" do imgproxy.
        for (const part of source.split(/[\n,;|"'[\]{}]+/)) {
            const last = part.split('?')[0].split('/').pop()?.replace(/@[a-z0-9]+$/i, '').trim();
            if (last && /\.[A-Za-z0-9]{2,5}$/.test(last)) out.add(refNameOf(last));
        }
    }
    return out;
}

const ageDays = (obj: BucketObject, now: Date) =>
    (now.getTime() - new Date(obj.lastModified).getTime()) / 86_400_000;

export function classify(objects: BucketObject[], referencedNames: Set<string>, opts: ClassifyOptions): Classification {
    const result: Classification = {
        orphans: [],
        referenced: [],
        skipped: { trash: [], protected: [], recent: [], 'unknown-area': [], placeholder: [] },
    };
    for (const obj of objects) {
        if (obj.key.startsWith(TRASH_PREFIX)) result.skipped.trash.push(obj);
        else if (obj.key.includes('.emptyFolderPlaceholder')) result.skipped.placeholder.push(obj);
        else if (PROTECTED.test(obj.key)) result.skipped.protected.push(obj);
        else if (!opts.includeUnknownAreas && !KNOWN_AREA.test(obj.key)) result.skipped['unknown-area'].push(obj);
        else if (referencedNames.has(refNameOf(obj.key))) result.referenced.push(obj);
        else if (ageDays(obj, opts.now) < opts.minAgeDays) result.skipped.recent.push(obj);
        else result.orphans.push(obj);
    }
    return result;
}

/** Pasta de resumo: `companies/3/assets/9/a.webp` → `companies/*\/assets`. */
export const groupOf = (key: string): string => {
    const p = key.split('/');
    if (p[0] === 'companies' && p.length > 3) return `companies/*/${p[2]}`;
    if ((p[0] === 'signatures' || p[0] === 'materials') && p.length > 2) return `${p[0]}/${p[1]}`;
    return p.length > 1 ? p[0] : '(raiz)';
};

export function summarize(objects: BucketObject[]): Array<{ group: string; count: number; mb: number }> {
    const map = new Map<string, { count: number; bytes: number }>();
    for (const o of objects) {
        const g = groupOf(o.key);
        const e = map.get(g) || { count: 0, bytes: 0 };
        e.count += 1;
        e.bytes += o.size || 0;
        map.set(g, e);
    }
    return Array.from(map.entries())
        .map(([group, e]) => ({ group, count: e.count, mb: Math.round((e.bytes / 1048576) * 10) / 10 }))
        .sort((a, b) => b.count - a.count);
}

/** Coluna que pode guardar referência a arquivo (pelo nome da coluna). */
export const FILE_COLUMN = /(file|img|image|photo|foto|path|signature|assinatura|doc|attach|anexo|avatar|logo|pdf|invoice|odometer|url|uri|thumb|media|picture|icon|banner|cover|capa)/i;

/** Tabelas de log/auditoria: citam arquivos antigos e manteriam órfãos para sempre. */
export const IGNORED_TABLE = /(audit|_logs?$|^logs?_|history_raw)/i;

// ── Leitura de dump (texto gerado por pg_restore / pg_dump plano) ────────────

/** Desfaz o escape do formato texto do COPY (\N = nulo, \t, \n, \\ ...). */
export const unescapeCopyField = (field: string): string | null =>
    field === '\\N' ? null : field.replace(/\\(.)/g, (_, c: string) => ({ t: '\t', n: '\n', r: '\r', b: '\b', f: '\f', v: '\v' } as Record<string, string>)[c] ?? c);

const COPY_HEADER = /^COPY\s+("?[\w$]+"?)\.("?[\w$]+"?)\s*\(([^)]*)\)\s+FROM\s+stdin;/i;
const unquote = (s: string) => s.trim().replace(/^"|"$/g, '');

/**
 * Lê as linhas de um dump em texto e junta os nomes de arquivo citados nas
 * colunas de arquivo das tabelas do schema public (mesmo critério da leitura
 * direta do banco). Devolve também as colunas lidas, para o relatório.
 */
export class DumpReferenceCollector {
    readonly names = new Set<string>();
    private readonly columns = new Set<string>();
    private current: { idx: number[] } | null = null;

    feed(line: string): void {
        if (this.current) {
            if (line === '\\.') { this.current = null; return; }
            const fields = line.split('\t');
            for (const i of this.current.idx) {
                const v = fields[i] === undefined ? null : unescapeCopyField(fields[i]);
                if (v) extractFileNames(v, this.names);
            }
            return;
        }
        const m = COPY_HEADER.exec(line);
        if (!m) return;
        const schema = unquote(m[1]);
        const table = unquote(m[2]);
        const cols = m[3].split(',').map(unquote);
        if (schema !== 'public' || IGNORED_TABLE.test(table)) { this.current = { idx: [] }; return; }
        const idx = cols.map((c, i) => (FILE_COLUMN.test(c) ? i : -1)).filter(i => i >= 0);
        idx.forEach(i => this.columns.add(`${table}.${cols[i]}`));
        this.current = { idx };
    }

    get readColumns(): string[] {
        return Array.from(this.columns).sort();
    }
}
