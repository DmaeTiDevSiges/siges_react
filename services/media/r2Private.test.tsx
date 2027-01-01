process.env.VITE_R2_WORKER_URL = 'https://w';
jest.mock('../core/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'tok' } } }) } } }));

import { downloadPrivateFile, uploadPrivateFile } from './r2Service';

const PATH = 'community/7/a.webp';

describe('fotos privadas no r2Service', () => {
    it('baixa pela rota privada, com o login', async () => {
        const blob = { size: 3 };
        global.fetch = jest.fn().mockResolvedValue({ ok: true, blob: async () => blob }) as never;
        expect(await downloadPrivateFile(PATH)).toBe(blob);
        expect(global.fetch).toHaveBeenCalledWith('https://w/private/community/7/a.webp',
            expect.objectContaining({ method: 'GET', headers: { Authorization: 'Bearer tok' } }));
    });

    it('foto negada vira erro', async () => {
        global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 404, json: async () => ({ error: 'Arquivo não encontrado' }) }) as never;
        await expect(downloadPrivateFile(PATH)).rejects.toThrow('Arquivo não encontrado');
    });

    it('envia pela rota privada', async () => {
        const open = jest.fn();
        class Xhr { upload = {}; status = 200; responseText = ''; onload = () => {}; open = open; setRequestHeader() {} send() { this.onload(); } }
        (global as any).XMLHttpRequest = Xhr;
        await uploadPrivateFile(new Blob(['x'], { type: 'image/webp' }), PATH);
        expect(open).toHaveBeenCalledWith('PUT', 'https://w/private/community/7/a.webp');
    });
});
