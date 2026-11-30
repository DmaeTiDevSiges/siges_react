import { filterUnitDocuments, formatFileSize, isDocumentExpired, titleFromFileName, validatePdfFile } from './unitDocuments';

const MB = 1024 * 1024;

describe('validatePdfFile', () => {
    it('aceita .PDF maiúsculo e sem tipo (Android)', () => {
        expect(validatePdfFile({ name: 'PLANTA.PDF', type: '', size: 10 }, 25 * MB)).toBeNull();
        expect(validatePdfFile({ name: 'a.pdf', type: 'application/octet-stream', size: 10 }, null)).toBeNull();
    });
    it('recusa o que não é PDF', () => {
        expect(validatePdfFile({ name: 'foto.pdf.jpg', type: 'image/jpeg', size: 10 }, null)).toBe('Envie um arquivo PDF.');
        expect(validatePdfFile({ name: 'foto.pdf', type: 'image/jpeg', size: 10 }, null)).toBe('Envie um arquivo PDF.');
    });
    it('recusa vazio e acima do limite', () => {
        expect(validatePdfFile({ name: 'a.pdf', type: 'application/pdf', size: 0 }, null)).toBe('O arquivo está vazio.');
        expect(validatePdfFile({ name: 'a.pdf', type: 'application/pdf', size: 30 * MB }, 25 * MB))
            .toBe('O arquivo tem 30,0 MB; o limite é 25,0 MB.');
    });
});

describe('titleFromFileName', () => {
    it('tira a extensão e troca "_" por espaço', () => {
        expect(titleFromFileName('laudo_spda_2026.pdf')).toBe('laudo spda 2026');
        expect(titleFromFileName(`${'a'.repeat(250)}.pdf`)).toHaveLength(200);
    });
});

describe('isDocumentExpired', () => {
    it('vence só depois da validade', () => {
        expect(isDocumentExpired('2026-11-26', '2026-11-26')).toBe(false);
        expect(isDocumentExpired('2026-11-25', '2026-11-26')).toBe(true);
        expect(isDocumentExpired(undefined, '2026-11-26')).toBe(false);
    });
});

describe('filterUnitDocuments', () => {
    const docs = [{ typeId: '1', title: 'Análise de Risco' }, { typeId: '2', title: 'Planta baixa' }];
    it('busca sem diferenciar acento e maiúscula, e filtra por tipo', () => {
        expect(filterUnitDocuments(docs, { typeId: '', search: 'analise' })).toEqual([docs[0]]);
        expect(filterUnitDocuments(docs, { typeId: '2', search: '' })).toEqual([docs[1]]);
    });
});

describe('formatFileSize', () => {
    it('mostra KB ou MB', () => {
        expect(formatFileSize(819200)).toBe('800 KB');
        expect(formatFileSize(2.4 * MB)).toBe('2,4 MB');
    });
});
