import * as fs from 'fs';
import * as path from 'path';

/** Cores de status para texto (`text-<status>-strong`): legíveis nas superfícies do app e no próprio fundo `-soft`. */
const css = fs.readFileSync(path.join(__dirname, '../../index.css'), 'utf8');
const readBlock = (selector: string): Record<string, string> => {
    const start = css.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`Bloco não encontrado: ${selector}`);
    return Object.fromEntries([...css.slice(start).split('}')[0].matchAll(/--color-([\w-]+): (#[0-9a-fA-F]{6})/g)].map(m => [m[1], m[2]]));
};

const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map(i => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
};

const base = readBlock('@theme');
const dark = readBlock(':root.dark');
const v2 = readBlock(':root.ui-v2');
const themes = {
    'Atual claro': base,
    'Atual escuro': { ...base, ...dark },
    'Novo claro': { ...base, ...v2 },
    'Novo escuro': { ...base, ...dark, ...v2, ...readBlock(':root.ui-v2.dark') },
};

describe.each(Object.entries(themes))('%s', (_name, tokens) => {
    it.each(['success', 'warning', 'danger', 'info'])('%s-strong passa de 4,5:1', status => {
        for (const background of ['surface', 'surface-2', 'bg', `${status}-soft`]) {
            expect(contrast(tokens[`${status}-strong`], tokens[background])).toBeGreaterThanOrEqual(4.5);
        }
    });

    it('botão de exclusão: branco sobre vermelho', () => {
        expect(contrast(tokens['on-danger'], tokens.danger)).toBeGreaterThanOrEqual(4.5);
    });
});
