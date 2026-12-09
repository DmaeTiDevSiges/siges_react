import type { StatusType } from '../../../../components/ui/StatusBadge';

export const brl = (value: number): string => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const qty = (value: number): string => value.toLocaleString('pt-BR', { maximumFractionDigits: 4 });
export const twoDecimals = (value: number): string => value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Máscara de moeda do app: só dígitos, lidos como centavos ("1234" → 12,34). */
export const maskedNumber = (text: string): number => Number(text.replace(/\D/g, '').slice(0, 13) || 0) / 100;
export const STATUS_LABEL = { draft: 'Rascunho', finalized: 'Entrada realizada', cancelled: 'Cancelada' } as const;
export const STATUS_STYLE: Record<keyof typeof STATUS_LABEL, StatusType> = { draft: 'pending', finalized: 'active', cancelled: 'error' };
/** Máscara de moeda: o cursor fica sempre no fim (à direita), onde os dígitos entram. */
export const caretAtEnd = (e: { currentTarget: HTMLInputElement }): void => {
    const input = e.currentTarget;
    requestAnimationFrame(() => input.setSelectionRange(input.value.length, input.value.length));
};
