import * as fs from 'fs';
import * as path from 'path';

const root = path.join(__dirname, '../..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');

describe('fontes do app (funcionam sem internet)', () => {
    const css = read('fonts.css');

    it('index.html não depende do Google Fonts', () => {
        expect(read('index.html')).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
        expect(read('services/media/screenshotService.ts')).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
    });

    it('todo arquivo declarado existe e é woff2', () => {
        const files = [...css.matchAll(/url\('([^']+)'\)/g)].map((m) => m[1]);
        expect(files).toHaveLength(5);
        files.forEach((file) => {
            expect(fs.readFileSync(path.join(root, file)).subarray(0, 4).toString('latin1')).toBe('wOF2');
        });
    });

    it('fonts.css vem antes do index.css, que pode sobrescrever os ícones', () => {
        const entry = read('index.tsx');
        expect(entry.indexOf("import './fonts.css'")).toBeGreaterThan(-1);
        expect(entry.indexOf("import './fonts.css'")).toBeLessThan(entry.indexOf("import './index.css'"));
    });

    describe('fonte do visual novo', () => {
        const index = read('index.css');
        const v2 = index.match(/:root\.ui-v2 \{[\s\S]*?\n\}/)![0];

        it('usa Figtree, com Inter de reserva', () => {
            expect(v2).toContain('--font-sans: "Figtree", "Inter", sans-serif;');
            expect(css.match(/font-family: 'Figtree'/g)).toHaveLength(2);
        });

        it('títulos em peso 600', () => {
            expect(v2).toContain('--text-display--font-weight: 600;');
            expect(v2).toContain('--text-title--font-weight: 600;');
        });

        it('o visual atual continua em Inter', () => {
            expect(index).toContain('--font-sans: "Inter", "sans-serif";');
        });
    });
});
