import * as fs from 'fs';
import * as path from 'path';

const read = (name: string) => fs.readFileSync(path.join(__dirname, '../../public', name), 'utf8');
const count = (text: string, tag: string) => text.split(`<${tag}>`).length;

describe('página de exclusão de conta', () => {
    it('tem versão em inglês com as mesmas seções, ligada à versão em português', () => {
        const pt = read('excluir-conta.html');
        const en = read('delete-account.html');
        expect(en).toContain('<html lang="en">');
        expect(en).toContain('30 days');
        expect(en).toContain('href="/excluir-conta.html"');
        expect(pt).toContain('href="/delete-account.html"');
        expect(count(en, 'h2')).toBe(count(pt, 'h2'));
        expect(count(en, 'li')).toBe(count(pt, 'li'));
    });

    it('a política em inglês leva à página em inglês', () => {
        expect(read('privacy.html')).toContain('href="/delete-account.html"');
    });
});
