import { classify, extractFileNames, refNameOf, stripVariant, summarize, FILE_COLUMN, IGNORED_TABLE, DumpReferenceCollector, type BucketObject } from './core';

const now = new Date('2026-12-20T00:00:00Z');
const obj = (key: string, daysOld = 100, size = 1000): BucketObject =>
    ({ key, size, lastModified: new Date(now.getTime() - daysOld * 86_400_000).toISOString() });
const opts = { now, minAgeDays: 30, includeUnknownAreas: false };

describe('nomes de arquivo', () => {
    it('variantes thumb/medium contam como o original', () => {
        expect(stripVariant('a_1.thumb.webp')).toBe('a_1.webp');
        expect(stripVariant('a_1.medium.webp')).toBe('a_1.webp');
        expect(refNameOf('companies/3/assets/9/Before_1.medium.webp')).toBe('before_1.webp');
    });

    it('extrai nomes de texto, caminho, URL, lista JSON e jsonb', () => {
        const names = new Set<string>();
        extractFileNames('before_1.webp', names);
        extractFileNames('companies/3/assets/9/x_2.webp', names);
        extractFileNames('https://img.siges/insecure/plain/s3://siges/companies/1/units/4/foto%20capa.jpg@webp?w=400', names);
        extractFileNames('["a_3.webp","b_4.webp"]', names);
        extractFileNames({ fotos: ['c_5.png'], doc: { nome: 'manual.pdf' } }, names);
        extractFileNames(['d_6.webp', null], names);
        // Nomes a mais (ex.: domínio da URL) só fazem manter arquivos; nunca mover.
        for (const n of ['a_3.webp', 'b_4.webp', 'before_1.webp', 'c_5.png', 'd_6.webp', 'foto capa.jpg', 'manual.pdf', 'x_2.webp']) {
            expect(names).toContain(n);
        }
    });

    it('não confunde número decimal ou texto comum com arquivo', () => {
        const names = extractFileNames('Valor 12.5 pago; ver obs');
        expect(names.size).toBe(0);
        expect(extractFileNames('Manual da Bomba.PDF').has('manual da bomba.pdf')).toBe(true);
    });
});

describe('classify', () => {
    it('separa referenciados, órfãos e ignorados', () => {
        const refs = new Set(['usada.webp']);
        const r = classify([
            obj('companies/3/assets/9/usada.webp'),
            obj('companies/3/assets/9/usada.thumb.webp'),
            obj('companies/3/assets/9/orfa.webp'),
            obj('companies/3/assets/9/nova.webp', 2),
            obj('trash/companies/3/assets/9/velha.webp'),
            obj('companies/1/units/4/documents/contrato.pdf'),
            obj('companies/1/orders/8/budgets/2/orc.pdf'),
            obj('orders_visits_assets/7/antiga.webp'),
            obj('test-auth-1.txt'),
            obj('.emptyFolderPlaceholder/x'),
        ], refs, opts);
        expect(r.referenced.map(o => o.key)).toEqual(['companies/3/assets/9/usada.webp', 'companies/3/assets/9/usada.thumb.webp']);
        expect(r.orphans.map(o => o.key)).toEqual(['companies/3/assets/9/orfa.webp']);
        expect(r.skipped.recent).toHaveLength(1);
        expect(r.skipped.trash).toHaveLength(1);
        expect(r.skipped.protected).toHaveLength(2);
        expect(r.skipped['unknown-area'].map(o => o.key)).toEqual(['orders_visits_assets/7/antiga.webp', 'test-auth-1.txt']);
        expect(r.skipped.placeholder).toHaveLength(1);
    });

    it('com includeUnknownAreas avalia as pastas antigas, mas nunca a lixeira nem os protegidos', () => {
        const r = classify([
            obj('orders_visits_assets/7/antiga.webp'),
            obj('trash/x/y.webp'),
            obj('companies/1/units/4/documents/c.pdf'),
        ], new Set(), { ...opts, includeUnknownAreas: true });
        expect(r.orphans.map(o => o.key)).toEqual(['orders_visits_assets/7/antiga.webp']);
    });

    it('arquivo referenciado não vira órfão mesmo sendo antigo; recente nunca é movido', () => {
        const r = classify([obj('users/5/avatar_1.webp', 900), obj('users/5/novo.webp', 1)], new Set(['avatar_1.webp']), opts);
        expect(r.orphans).toHaveLength(0);
    });
});

describe('summarize', () => {
    it('agrupa por pasta de primeiro nível (empresa genérica)', () => {
        expect(summarize([
            obj('companies/3/assets/9/a.webp', 100, 1048576),
            obj('companies/4/assets/1/b.webp', 100, 1048576),
            obj('signatures/visits/7/s.png'),
        ])).toEqual([
            { group: 'companies/*/assets', count: 2, mb: 2 },
            { group: 'signatures/visits', count: 1, mb: 0 },
        ]);
    });
});

describe('colunas lidas no banco', () => {
    it.each(['img_file_name', 'before_img_files_names', 'doc_file_path', 'ov_signature_leader_name', 'odometer_img_name', 'logo_url', 'invoice_img_path'])(
        '%s é coluna de arquivo', c => expect(FILE_COLUMN.test(c)).toBe(true));
    it.each(['description', 'name', 'status_id'])('%s não é', c => expect(FILE_COLUMN.test(c)).toBe(false));
    it('tabelas de auditoria/log ficam de fora', () => {
        expect(IGNORED_TABLE.test('audits_logs')).toBe(true);
        expect(IGNORED_TABLE.test('orders_visits_assets')).toBe(false);
    });
});

describe('DumpReferenceCollector (dump em texto)', () => {
    const feedAll = (text: string) => {
        const c = new DumpReferenceCollector();
        text.split('\n').forEach(l => c.feed(l));
        return c;
    };

    it('lê só as colunas de arquivo das tabelas do public, com nulos e escapes', () => {
        const c = feedAll([
            'SET statement_timeout = 0;',
            'COPY public.orders_visits_assets (id, description, before_img_file_path, before_img_files_names) FROM stdin;',
            '1\tfoto_na_descricao.webp\tcompanies/3/assets/9\t["a_1.webp", "b_2.webp"]',
            '2\t\\N\t\\N\t\\N',
            '\\.',
            'COPY public.assets (id, img_file_path, img_file_name) FROM stdin;',
            '9\tcompanies/3/assets/9\tcapa\\tcom_tab.webp',
            '\\.',
            'COPY auth.users (id, avatar_url) FROM stdin;',
            '1\tusers/1/auth.webp',
            '\\.',
            'COPY public.audits_logs (id, file_name) FROM stdin;',
            '1\tantigo.webp',
            '\\.',
        ].join('\n'));
        expect(c.names).toContain('a_1.webp');
        expect(c.names).toContain('b_2.webp');
        expect(c.names).toContain('capa\tcom_tab.webp'); // \t do COPY vira tabulação de verdade
        expect(c.names.has('foto_na_descricao.webp')).toBe(false); // coluna "description" não é de arquivo
        expect(c.names.has('auth.webp')).toBe(false);              // fora do schema public
        expect(c.names.has('antigo.webp')).toBe(false);            // tabela de auditoria
        expect(c.readColumns).toEqual([
            'assets.img_file_name', 'assets.img_file_path',
            'orders_visits_assets.before_img_file_path', 'orders_visits_assets.before_img_files_names',
        ]);
    });

    it('nomes de coluna entre aspas', () => {
        const c = feedAll(['COPY public."Users" ("id", "img_file_name") FROM stdin;', '1\tx_9.webp', '\\.'].join('\n'));
        expect(c.names).toContain('x_9.webp');
    });
});
