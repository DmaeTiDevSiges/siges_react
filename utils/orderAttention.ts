import type { Order } from '../types';
import { getBrazilDateInputValue, parseBrazilDate } from './formatters';

/** O que precisa de atenção nas listas de SS e OS: idade, prioridade e ordem dos cartões. */

export type OrderSort = 'urgent' | 'oldest' | 'newest';
export type AgeLevel = 'normal' | 'warning' | 'late';

export const ORDER_SORT_OPTIONS: { id: OrderSort; label: string }[] = [
    { id: 'urgent', label: 'Mais urgentes' },
    { id: 'oldest', label: 'Mais antigas' },
    { id: 'newest', label: 'Mais recentes' },
];

const PRIORITIES: Record<string, { label: string; rank: number }> = {
    AT: { label: 'Alta', rank: 0 },
    MD: { label: 'Média', rank: 1 },
    BX: { label: 'Baixa', rank: 2 },
};
const UNKNOWN_RANK = 3;

const priorityOf = (code?: string) => PRIORITIES[(code || '').trim().toUpperCase()];

/** "MD" → "Média". Código fora dos conhecidos aparece como veio. */
export const priorityLabel = (code?: string): string => priorityOf(code)?.label ?? code ?? '';

/** Dias de calendário no horário de Brasília. Sem data válida: null. */
export const daysSince = (date?: string | null, now: Date = new Date()): number | null => {
    if (!date || Number.isNaN(parseBrazilDate(date).getTime())) return null;
    const day = (value: string | Date) => Date.parse(`${getBrazilDateInputValue(value)}T00:00:00Z`);
    return Math.max(0, Math.round((day(now) - day(date)) / 86_400_000));
};

export const ageLabel = (days: number): string =>
    days === 0 ? 'hoje' : days === 1 ? 'ontem' : `${days} dias`;

/** Mesmos cortes dos botões de período: acima de 15 dias, atenção; acima de 30, atrasada. */
export const ageLevel = (days: number): AgeLevel =>
    days > 30 ? 'late' : days > 15 ? 'warning' : 'normal';

/** O banco grava as situações sem acento ("AVALIACAO"). */
const ACCENTS: [RegExp, string][] = [[/avaliacao/i, 'Avaliação'], [/execucao/i, 'Execução'], [/concluida/i, 'Concluída']];
const withAccents = (text: string) => ACCENTS.reduce((result, [plain, accented]) => result.replace(plain, accented), text);

/** Situação como veio do banco; na suspensa, com o tempo parada: "SUSPENSA há 12 dias". */
export const situationText = (order: Pick<Order, 'statusId' | 'statusDescription' | 'statusAt'>): string => {
    const text = withAccents(order.statusDescription ?? '');
    const days = Number(order.statusId) === 6 ? daysSince(order.statusAt) : null;
    return text && days !== null ? `${text} ${ageLabel(days)}` : text;
};

/** Cópia ordenada. Sem data vai para o fim. */
export const sortOrders = <T extends Pick<Order, 'requestedAt' | 'priorityCode'>>(orders: T[], sort: OrderSort): T[] =>
    orders
        .map(order => ({
            order,
            time: order.requestedAt ? parseBrazilDate(order.requestedAt).getTime() : NaN,
            rank: sort === 'urgent' ? priorityOf(order.priorityCode)?.rank ?? UNKNOWN_RANK : 0,
        }))
        .sort((a, b) => {
            if (a.rank !== b.rank) return a.rank - b.rank;
            if (Number.isNaN(a.time) || Number.isNaN(b.time)) return Number(Number.isNaN(a.time)) - Number(Number.isNaN(b.time));
            return sort === 'newest' ? b.time - a.time : a.time - b.time;
        })
        .map(({ order }) => order);
