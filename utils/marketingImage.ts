/** Imagem de antes e depois do post de divulgação. */
import { fetchImageAsJpeg } from '../services/media/imageDownload';
import type { MarketingChannel } from './marketingRules';

export interface Rect { x: number; y: number; w: number; h: number }
export interface MarketingLayout { width: number; height: number; before: Rect; after: Rect; footer: Rect }

const GAP = 20;
const FOOTER = 150;

export function getMarketingLayout(channel: MarketingChannel): MarketingLayout {
    const [width, height] = channel === 'instagram' ? [1080, 1350] : [1200, 1200];
    const photos = height - FOOTER;
    const footer = { x: 0, y: photos, w: width, h: FOOTER };
    if (channel !== 'instagram') {
        const w = (width - GAP) / 2;
        return { width, height, footer, before: { x: 0, y: 0, w, h: photos }, after: { x: w + GAP, y: 0, w, h: photos } };
    }
    const h = (photos - GAP) / 2;
    return { width, height, footer, before: { x: 0, y: 0, w: width, h }, after: { x: 0, y: h + GAP, w: width, h } };
}

const loadImage = async (url: string): Promise<HTMLImageElement> => {
    const { blob } = await fetchImageAsJpeg(url);
    const objectUrl = URL.createObjectURL(blob);
    try {
        return await new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error('Não foi possível abrir a foto.'));
            img.src = objectUrl;
        });
    } finally {
        URL.revokeObjectURL(objectUrl);
    }
};

/** Preenche a área toda, cortando o excesso pelas bordas. */
const drawCover = (ctx: CanvasRenderingContext2D, img: HTMLImageElement, { x, y, w, h }: Rect) => {
    const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const sw = w / scale;
    const sh = h / scale;
    ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
};

const drawLabel = (ctx: CanvasRenderingContext2D, text: string, { x, y }: Rect) => {
    ctx.font = '700 40px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(text).width + 48;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.fillRect(x + 28, y + 28, w, 72);
    ctx.fillStyle = 'white';
    ctx.fillText(text, x + 52, y + 66);
};

/** JPEG em data URL. Logo que não carrega dá lugar ao nome da empresa. */
export async function composeMarketingImage({ channel, beforeUrl, afterUrl, logoUrl, companyName }: {
    channel: MarketingChannel;
    beforeUrl: string;
    afterUrl: string;
    logoUrl?: string;
    companyName?: string;
}): Promise<string> {
    const layout = getMarketingLayout(channel);
    const [before, after, logo] = await Promise.all([
        loadImage(beforeUrl), loadImage(afterUrl), logoUrl ? loadImage(logoUrl).catch(() => null) : null,
    ]);
    const canvas = document.createElement('canvas');
    canvas.width = layout.width;
    canvas.height = layout.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Não foi possível montar a imagem neste aparelho.');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, layout.width, layout.height);
    drawCover(ctx, before, layout.before);
    drawCover(ctx, after, layout.after);
    drawLabel(ctx, 'ANTES', layout.before);
    drawLabel(ctx, 'DEPOIS', layout.after);

    const { footer } = layout;
    const middle = footer.y + footer.h / 2;
    if (logo) {
        const scale = Math.min((footer.w - 120) / logo.naturalWidth, (footer.h - 50) / logo.naturalHeight);
        const w = logo.naturalWidth * scale;
        const h = logo.naturalHeight * scale;
        ctx.drawImage(logo, (footer.w - w) / 2, middle - h / 2, w, h);
    } else if (companyName) {
        ctx.font = '700 44px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'black';
        ctx.fillText(companyName, footer.w / 2, middle, footer.w - 120);
    }
    return canvas.toDataURL('image/jpeg', 0.92);
}
