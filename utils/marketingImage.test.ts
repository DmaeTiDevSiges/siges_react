jest.mock('../services/media/imageDownload', () => ({ fetchImageAsJpeg: jest.fn() }));
import { getMarketingLayout } from './marketingImage';

it('tamanhos de cada canal', () => {
    expect(getMarketingLayout('linkedin')).toMatchObject({ width: 1200, height: 1200 });
    expect(getMarketingLayout('community')).toEqual(getMarketingLayout('linkedin'));
    expect(getMarketingLayout('instagram')).toMatchObject({ width: 1080, height: 1350 });
});

it('LinkedIn lado a lado; Instagram uma sobre a outra', () => {
    const linkedin = getMarketingLayout('linkedin');
    expect(linkedin.before.y).toBe(linkedin.after.y);
    expect(linkedin.before.x).toBeLessThan(linkedin.after.x);
    const instagram = getMarketingLayout('instagram');
    expect(instagram.before.x).toBe(instagram.after.x);
    expect(instagram.before.y).toBeLessThan(instagram.after.y);
});

it.each(['linkedin', 'instagram'] as const)('%s: nada se sobrepõe nem sai da borda', channel => {
    const { width, height, before, after, footer } = getMarketingLayout(channel);
    const rects = [before, after, footer];
    for (const r of rects) {
        expect(Math.min(r.x, r.y)).toBeGreaterThanOrEqual(0);
        expect(r.x + r.w).toBeLessThanOrEqual(width);
        expect(r.y + r.h).toBeLessThanOrEqual(height);
    }
    for (const [a, b] of [[before, after], [before, footer], [after, footer]]) {
        expect(a.x + a.w <= b.x || a.y + a.h <= b.y).toBe(true);
    }
});
