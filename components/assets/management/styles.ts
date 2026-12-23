/** Classes comuns às abas da Gestão de Ativos (mesmo visual da aba Orçamentos). */
export const CARD = 'bg-white dark:bg-card-dark rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm';
export const HEADING = 'text-sm font-black text-slate-800 dark:text-white';
export const MUTED = 'text-xs text-slate-500 dark:text-slate-400';
export const CELL_LABEL = 'text-[11px] font-bold text-slate-500 dark:text-slate-400';

/** Botão de uma escolha entre poucas (prazo, agrupamento). */
export const choiceClass = (active: boolean): string =>
    `min-h-[44px] px-4 rounded-xl border text-xs font-bold transition-colors ${active
        ? 'bg-primary-dark border-primary-dark text-white'
        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-primary/50'}`;

export const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;
