import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

const root = path.resolve(__dirname, '../..');
const { included, excluded } = JSON.parse(fs.readFileSync(path.join(root, 'assets/fonts/icon-names.json'), 'utf8')) as
    { included: string[]; excluded: string[] };

/** Texto que pode ser nome de ícone: entre aspas ou como conteúdo de uma tag JSX. */
const candidates = (source: string): string[] =>
    [...source.matchAll(/(?<=['"`>]\s*)[a-z0-9_]+(?=\s*['"`<])/g)].map(m => m[0]);

describe('fonte de ícones reduzida', () => {
    it('tem todo ícone citado no código (se falhar: npm run icons:subset)', () => {
        const missing = new Set(excluded);
        const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '--', '*.ts', '*.tsx'], { cwd: root, encoding: 'utf8' })
            .split('\n')
            .filter(f => f && !/^(docs|workers|dist|android|ios|release|\.claude)/.test(f) && fs.existsSync(path.join(root, f)));
        const found = files.flatMap(f =>
            candidates(fs.readFileSync(path.join(root, f), 'utf8')).filter(w => missing.has(w)).map(w => `${w} (${f})`));
        expect(files.length).toBeGreaterThan(100);
        expect([...new Set(found)]).toEqual([]);
    });

    it('mantém os ícones básicos', () => {
        expect(included).toEqual(expect.arrayContaining(['search', 'close', 'delete', 'arrow_back', 'progress_activity', 'lightbulb']));
    });
});
