/**
 * Regras dos documentos (PDF) das unidades.
 * Plano: docs/PLANO_DOCUMENTOS_UNIDADES.md
 */

const MB = 1024 * 1024;
/** Alguns aparelhos Android entregam o PDF sem tipo ou como binário genérico. */
const PDF_TYPES = new Set(['', 'application/pdf', 'application/octet-stream']);

export const formatFileSize = (bytes: number): string =>
    bytes < MB
        ? `${Math.round(bytes / 1024)} KB`
        : `${(bytes / MB).toFixed(1).replace('.', ',')} MB`;

/** Mensagem do problema, ou null quando o arquivo pode ser enviado. */
export const validatePdfFile = (file: { name: string; type: string; size: number }, maxBytes: number | null): string | null => {
    if (!/\.pdf$/i.test(file.name) || !PDF_TYPES.has(file.type)) return 'Envie um arquivo PDF.';
    if (!file.size) return 'O arquivo está vazio.';
    if (maxBytes !== null && file.size > maxBytes) {
        return `O arquivo tem ${formatFileSize(file.size)}; o limite é ${formatFileSize(maxBytes)}.`;
    }
    return null;
};

/** Título sugerido a partir do nome do arquivo. */
export const titleFromFileName = (name: string): string =>
    name.replace(/\.[^.]+$/, '').replace(/_+/g, ' ').trim().slice(0, 200);

/** Datas no formato YYYY-MM-DD. No dia da validade o documento ainda vale. */
export const isDocumentExpired = (expiresAt: string | undefined | null, today: string): boolean =>
    !!expiresAt && expiresAt < today;

const normalize = (text: string): string =>
    text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export const filterUnitDocuments = <T extends { typeId: string; title: string }>(
    docs: T[], filter: { typeId: string; search: string },
): T[] => {
    const search = normalize(filter.search.trim());
    return docs.filter(doc =>
        (!filter.typeId || doc.typeId === filter.typeId) && (!search || normalize(doc.title).includes(search)));
};
