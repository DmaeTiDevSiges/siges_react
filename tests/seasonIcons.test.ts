import * as fs from 'fs';
import * as path from 'path';

const root = path.join(__dirname, '..');
const sets = path.join(root, 'resources/icons');
const pngSize = (file: string) => { const b = fs.readFileSync(file); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
const list = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? list(path.join(dir, e.name)).map((f) => `${e.name}/${f}`) : [e.name])).sort();

describe('ícones instalados de fim de ano (scripts/season-icons.mjs)', () => {
    const normal = list(path.join(sets, 'normal'));

    it.each(['christmas', 'new-year'])('%s: mesmos arquivos e tamanhos do conjunto normal', (season) => {
        expect(list(path.join(sets, season))).toEqual(normal);
        for (const f of normal) expect(pngSize(path.join(sets, season, f))).toEqual(pngSize(path.join(sets, 'normal', f)));
    });

    it('o desktop usa o próprio ícone, não o logo da web', () => {
        const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
        for (const os of ['win', 'mac', 'linux']) expect(pkg.build[os].icon).toBe('resources/desktop-icon.png');
        expect(fs.existsSync(path.join(root, 'resources/desktop-icon.png'))).toBe(true);
    });
});
