import React from 'react';

export type BudgetActionTone = 'primary' | 'success' | 'danger' | 'danger-outline' | 'neutral';

interface BudgetActionButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    tone?: BudgetActionTone;
    /** Ícone Material Symbols à esquerda do texto. */
    icon?: string;
    /** Menor, para usar dentro da tabela do card. */
    compact?: boolean;
}

const TONES: Record<BudgetActionTone, string> = {
    primary: 'bg-primary hover:bg-primary-dark text-white shadow-lg shadow-primary/20',
    success: 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-600/20',
    // Exclusão: fundo vermelho e texto branco (padrão do app).
    danger: 'bg-red-600 hover:bg-red-700 text-white shadow-lg shadow-red-600/20',
    'danger-outline': 'border border-red-200 dark:border-red-900/40 text-red-600 dark:text-red-400 bg-white dark:bg-transparent hover:bg-red-50 dark:hover:bg-red-900/10',
    neutral: 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 bg-white dark:bg-transparent hover:bg-slate-50 dark:hover:bg-slate-800',
};

/** Botão de ação dos orçamentos no estilo dos cards do app (maiúsculas, ícone, cantos 2xl). */
export const BudgetActionButton: React.FC<BudgetActionButtonProps> = ({
    tone = 'primary', icon, compact = false, className = '', children, type = 'button', ...props
}) => (
    <button
        type={type}
        className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap font-black uppercase tracking-widest rounded-2xl transition-all active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed disabled:active:scale-100 ${
            compact ? 'h-8 px-3 text-[10px] rounded-xl' : 'h-10 px-4 text-[11px]'
        } ${TONES[tone]} ${className}`}
        {...props}
    >
        {icon && <span aria-hidden="true" className={`material-symbols-outlined ${compact ? 'text-[16px]' : 'text-[18px]'}`}>{icon}</span>}
        {children}
    </button>
);
