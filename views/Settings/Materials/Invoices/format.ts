export const brl = (value: number): string => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const qty = (value: number): string => value.toLocaleString('pt-BR', { maximumFractionDigits: 4 });
/** "2,5" ou "2.5" → 2.5; vazio ou inválido → NaN. */
export const parseDecimal = (text: string): number => {
    const clean = text.trim().includes(',') ? text.trim().replace(/\./g, '').replace(',', '.') : text.trim();
    return clean === '' ? NaN : Number(clean);
};
export const STATUS_LABEL = { draft: 'Rascunho', finalized: 'Finalizada', cancelled: 'Cancelada' } as const;
