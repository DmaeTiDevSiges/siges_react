import { compressForUpload } from '../media/imageCompressionService';
import { uploadPrivateFile } from '../media/r2Service';
import { newOfflineUuid } from '../offline/offlineUuid';

const EXTENSIONS: Record<string, string> = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' };

/**
 * Regrava e envia uma foto da Comunidade ao armazenamento privado; devolve o caminho a gravar na publicação.
 * A foto original nunca sobe: ela pode levar a localização (GPS) de onde foi tirada.
 */
export const uploadCommunityPhoto = async (file: File, userId: string, onProgress?: (progress: number) => void): Promise<string> => {
    // Blob em vez de File: com File, a compressão devolve WebP pequeno sem regravar.
    const original = new Blob([file], { type: file.type });
    const photo = await compressForUpload(original);
    const extension = EXTENSIONS[photo.type];
    if (photo === original || !extension) throw new Error('Não foi possível preparar a foto. Tente outra.');

    const path = `community/${userId}/${newOfflineUuid()}.${extension}`;
    await uploadPrivateFile(photo, path, onProgress);
    return path;
};
