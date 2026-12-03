import { catalogStockNotice } from './catalogStockNotice';

describe('catalogStockNotice', () => {
    it('sem data do aparelho: sem aviso', () => {
        expect(catalogStockNotice(null)).toBeNull();
    });
    it('mostra data e hora de São Paulo', () => {
        const text = catalogStockNotice(Date.UTC(2026, 11, 3, 15, 30))!;
        expect(text.startsWith('Estoque do aparelho, baixado em ')).toBe(true);
        expect(text).toContain('03/12');
        expect(text).toContain('12:30');
    });
});
