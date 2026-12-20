import * as path from 'path';
import { APP_URL, resolveAppFile } from './appFiles';

const DIST = path.resolve('/opt/siges/dist');

describe('resolveAppFile', () => {
    it('abre o index.html na raiz e nas rotas do app', () => {
        const index = path.join(DIST, 'index.html');
        expect(resolveAppFile(APP_URL, DIST)).toBe(index);
        expect(resolveAppFile(`${APP_URL}?screen=users-tracker#/x`, DIST)).toBe(index);
        expect(resolveAppFile(`${APP_URL}app`, DIST)).toBe(index);
    });

    it('resolve os caminhos absolutos dentro de dist', () => {
        expect(resolveAppFile(`${APP_URL}assets/index-abc.js`, DIST)).toBe(path.join(DIST, 'assets', 'index-abc.js'));
        expect(resolveAppFile(`${APP_URL}siges_logo.png?v=1`, DIST)).toBe(path.join(DIST, 'siges_logo.png'));
    });

    it('recusa caminho fora de dist, outro host e URL inválida', () => {
        expect(resolveAppFile(`${APP_URL}..%2F..%2Fetc%2Fpasswd.txt`, DIST)).toBeNull();
        expect(resolveAppFile('app://outro/index.html', DIST)).toBeNull();
        expect(resolveAppFile(`${APP_URL}%E0%A4%A`, DIST)).toBeNull();
    });
});
