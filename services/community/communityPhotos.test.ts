const compressForUpload = jest.fn();
const uploadPrivateFile = jest.fn();
jest.mock('../media/imageCompressionService', () => ({ compressForUpload: (...a: unknown[]) => compressForUpload(...a) }));
jest.mock('../media/r2Service', () => ({ uploadPrivateFile: (...a: unknown[]) => uploadPrivateFile(...a) }));

import { uploadCommunityPhoto } from './communityPhotos';

const photo = () => new File(['original com gps'], 'IMG_1.heic', { type: 'image/webp' });
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

beforeEach(() => {
    jest.clearAllMocks();
    uploadPrivateFile.mockResolvedValue(undefined);
});

describe('uploadCommunityPhoto', () => {
    it.each([['image/webp', 'webp'], ['image/jpeg', 'jpg'], ['image/png', 'png']])('%s vira .%s na pasta da pessoa', async (type, ext) => {
        const compressed = new Blob(['x'], { type });
        compressForUpload.mockResolvedValue(compressed);
        const path = await uploadCommunityPhoto(photo(), '7');
        expect(path).toMatch(new RegExp(`^community/7/${UUID}\\.${ext}$`));
        expect(uploadPrivateFile).toHaveBeenCalledWith(compressed, path, undefined);
    });

    it('cada envio tem um nome próprio', async () => {
        compressForUpload.mockImplementation(async () => new Blob(['x'], { type: 'image/webp' }));
        expect(await uploadCommunityPhoto(photo(), '7')).not.toBe(await uploadCommunityPhoto(photo(), '7'));
    });

    it('sempre regrava: não manda File, que a compressão poderia devolver intacto', async () => {
        compressForUpload.mockResolvedValue(new Blob(['x'], { type: 'image/webp' }));
        await uploadCommunityPhoto(photo(), '7');
        expect(compressForUpload.mock.calls[0][0]).not.toBeInstanceOf(File);
    });

    it('se a foto voltar sem regravar, não envia (poderia levar a localização)', async () => {
        compressForUpload.mockImplementation(async (file: Blob) => file);
        await expect(uploadCommunityPhoto(photo(), '7')).rejects.toThrow('Não foi possível preparar a foto. Tente outra.');
        expect(uploadPrivateFile).not.toHaveBeenCalled();
    });
});
