import { formatDateInBrazil } from '../../utils/formatters';

/** Aviso sob a busca de materiais quando o estoque mostrado é o do download. */
export const catalogStockNotice = (savedAt: number | null): string | null =>
    savedAt === null
        ? null
        : `Estoque do aparelho, baixado em ${formatDateInBrazil(savedAt, 'dateTime', 'pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`;
