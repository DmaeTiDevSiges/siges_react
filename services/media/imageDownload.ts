/**
 * imageDownload.ts
 * Baixar foto sempre em JPG. As fotos ficam guardadas em WebP no R2 (menores);
 * para quem baixa (WhatsApp, e-mail, Word, laudos) o JPG é mais compatível.
 *
 * 1. Pede ao imgproxy a mesma foto em JPEG (ele lê o original direto do R2).
 * 2. Se o imgproxy não estiver configurado, não aceitar a URL (blob/data do
 *    modo offline) ou falhar, converte no próprio aparelho via canvas.
 * 3. Se nem isso der, devolve o arquivo original.
 */
import { generateUrl } from './imgproxyService';

const JPEG_QUALITY = 0.92;

/** Nome do arquivo com extensão .jpg (`after_123_abc.webp` → `after_123_abc.jpg`). */
export const toJpegFileName = (src: string, fallback = `imagem-${Date.now()}`): string => {
    let base = '';
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
        base = decodeURIComponent(src.split('?')[0].split('#')[0].split('/').pop() || '');
    }
    base = base.replace(/\.[a-z0-9]{2,5}$/i, '') || fallback;
    return `${base}.jpg`;
};

const isJpeg = (blob: Blob) => blob.type === 'image/jpeg' || blob.type === 'image/jpg';

/** Converte qualquer imagem que o navegador saiba abrir em JPEG (fundo branco onde houver transparência). */
export const convertBlobToJpeg = async (blob: Blob, quality = JPEG_QUALITY): Promise<Blob> => {
    const url = URL.createObjectURL(blob);
    try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error('Não foi possível abrir a imagem'));
            el.src = url;
        });
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas indisponível');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        const out = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
        if (!out) throw new Error('Falha ao gerar JPEG');
        return out;
    } finally {
        URL.revokeObjectURL(url);
    }
};

const fetchBlob = async (url: string): Promise<Blob> => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Falha ao buscar imagem (${response.status})`);
    return response.blob();
};

/** Busca a imagem de `src` e devolve um JPEG pronto para salvar. */
export const fetchImageAsJpeg = async (src: string): Promise<{ blob: Blob; fileName: string }> => {
    const fileName = toJpegFileName(src);

    // 1. imgproxy (servidor) — só quando ele de fato gerou outra URL
    const proxyUrl = generateUrl(src, { format: 'jpeg', quality: Math.round(JPEG_QUALITY * 100) });
    if (proxyUrl !== src) {
        try {
            const blob = await fetchBlob(proxyUrl);
            if (isJpeg(blob)) return { blob, fileName };
        } catch (error) {
            console.warn('imgproxy indisponível para o download; convertendo no aparelho.', error);
        }
    }

    // 2. original + conversão local
    const original = await fetchBlob(src);
    if (isJpeg(original)) return { blob: original, fileName };
    try {
        return { blob: await convertBlobToJpeg(original), fileName };
    } catch (error) {
        // 3. não deu para converter: entrega o original com a extensão dele
        console.warn('Conversão para JPEG falhou; baixando o original.', error);
        const ext = (original.type.split('/')[1] || 'webp').replace('jpeg', 'jpg');
        return { blob: original, fileName: fileName.replace(/\.jpg$/, `.${ext}`) };
    }
};
