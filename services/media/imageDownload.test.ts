jest.mock('./imgproxyService', () => ({ generateUrl: jest.fn() }));

import { generateUrl } from './imgproxyService';
import { fetchImageAsJpeg, toJpegFileName } from './imageDownload';

const mockGenerateUrl = generateUrl as jest.Mock;
const R2 = 'https://pub-x.r2.dev/companies/1/visits/after_1797596368700_sooj4l.webp';
const PROXY = 'https://img.example/sig/f:jpeg/abc';

const blobResponse = (type: string, ok = true) =>
    ({ ok, status: ok ? 200 : 502, blob: async () => new Blob(['x'], { type }) });

describe('toJpegFileName', () => {
    it('troca a extensão para .jpg', () => {
        expect(toJpegFileName(R2)).toBe('after_1797596368700_sooj4l.jpg');
        expect(toJpegFileName('https://a/b/foto.png?v=2')).toBe('foto.jpg');
    });

    it('usa o nome reserva para blob/data', () => {
        expect(toJpegFileName('blob:http://localhost/123', 'imagem')).toBe('imagem.jpg');
        expect(toJpegFileName('data:image/webp;base64,AAA', 'imagem')).toBe('imagem.jpg');
    });
});

describe('fetchImageAsJpeg', () => {
    const fetchMock = jest.fn();
    beforeEach(() => {
        fetchMock.mockReset();
        mockGenerateUrl.mockReset();
        (global as any).fetch = fetchMock;
    });

    it('pede o JPEG ao imgproxy', async () => {
        mockGenerateUrl.mockReturnValue(PROXY);
        fetchMock.mockResolvedValue(blobResponse('image/jpeg'));

        const { blob, fileName } = await fetchImageAsJpeg(R2);

        expect(mockGenerateUrl).toHaveBeenCalledWith(R2, expect.objectContaining({ format: 'jpeg' }));
        expect(fetchMock).toHaveBeenCalledWith(PROXY);
        expect(blob.type).toBe('image/jpeg');
        expect(fileName).toBe('after_1797596368700_sooj4l.jpg');
    });

    it('se o imgproxy falhar, busca o original (já JPEG) direto', async () => {
        mockGenerateUrl.mockReturnValue(PROXY);
        fetchMock
            .mockResolvedValueOnce(blobResponse('text/plain', false))
            .mockResolvedValueOnce(blobResponse('image/jpeg'));
        jest.spyOn(console, 'warn').mockImplementation(() => {});

        const { blob } = await fetchImageAsJpeg('https://pub-x.r2.dev/a.jpg');

        expect(fetchMock).toHaveBeenLastCalledWith('https://pub-x.r2.dev/a.jpg');
        expect(blob.type).toBe('image/jpeg');
    });

    it('sem conversão possível (node, sem canvas), entrega o original com a extensão dele', async () => {
        mockGenerateUrl.mockImplementation((src: string) => src); // imgproxy não configurado
        fetchMock.mockResolvedValue(blobResponse('image/webp'));
        jest.spyOn(console, 'warn').mockImplementation(() => {});

        const { blob, fileName } = await fetchImageAsJpeg(R2);

        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(blob.type).toBe('image/webp');
        expect(fileName).toBe('after_1797596368700_sooj4l.webp');
    });
});
