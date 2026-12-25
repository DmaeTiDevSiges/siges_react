import React from 'react';

interface ToolbarButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    /** Nome acessível e dica do botão. */
    label: string;
    icon: string;
    /** Ligado/aberto: tom da marca, igual ao menu de ordem. */
    isActive?: boolean;
    /** Conteúdo depois do ícone (contador, seta). */
    children?: React.ReactNode;
}

/** Botão da barra de filtros (estilo Novo): pílula de 36 px à vista, com 44 px de área de toque, igual a "Filtros". */
export const ToolbarButton: React.FC<ToolbarButtonProps> = ({ label, icon, isActive = false, children, className = '', ...props }) => (
    <button
        type="button"
        title={label}
        aria-label={label}
        {...props}
        className={`group flex h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-full focus:outline-none ${className}`}
    >
        <span className={`relative flex h-9 min-w-9 items-center justify-center gap-1 rounded-full text-label font-semibold transition-colors group-focus-visible:ring-2 group-focus-visible:ring-brand/40 ${children ? 'px-2.5' : ''} ${isActive ? 'bg-brand-soft text-brand' : 'bg-surface-2 text-fg group-hover:text-brand'}`}>
            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">{icon}</span>
            {children}
        </span>
    </button>
);
