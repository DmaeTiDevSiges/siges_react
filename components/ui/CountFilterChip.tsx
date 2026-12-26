import React from 'react';
import { AnimatedValue, formatCount } from './AnimatedValue';

interface CountFilterChipProps {
    label: string;
    count: number;
    isSelected: boolean;
    onClick: () => void;
    /** Ícone do Material Symbols. */
    icon?: string;
    /** Cor do ícone quando a opção não está escolhida. */
    iconClassName?: string;
    /** Chama a atenção enquanto houver registros: contorno pulsando e badge na cor. */
    highlight?: 'danger' | 'success';
    /** Chave do `AnimatedValue`, única na tela. */
    memoryKey: string;
}

const HIGHLIGHT = {
    danger: { ring: 'ring-2 ring-danger/50 animate-pulse', badge: 'bg-danger text-on-danger' },
    success: { ring: 'ring-2 ring-success/50 animate-pulse', badge: 'bg-success-strong text-white dark:text-black' },
};

/**
 * Filtro com quantidade: pílula com borda fina, preenchida quando escolhida.
 * A quantidade vai no badge do canto e some quando é zero.
 */
export const CountFilterChip: React.FC<CountFilterChipProps> = ({
    label, count, isSelected, onClick, icon, iconClassName = 'text-fg-muted', highlight, memoryKey,
}) => {
    const hasCount = count > 0;
    const active = highlight && hasCount ? HIGHLIGHT[highlight] : null;
    // Ao passar o mouse: mesmo realce dos cartões de OS e SS (RECORD_CARD_HOVER).
    const surface = isSelected
        ? 'border-brand bg-brand text-on-brand hover:bg-brand-strong'
        : `border-fg/15 bg-surface hover:animate-none hover:border-brand hover:bg-brand-soft hover:text-fg hover:ring-2 hover:ring-inset hover:ring-brand/40 ${hasCount ? 'text-fg' : 'text-fg-muted'} ${active?.ring ?? ''}`;
    // Escolhida: badge invertido e com contorno, para se destacar da pílula preenchida.
    const badge = isSelected ? 'bg-surface text-fg ring-2 ring-brand' : active?.badge ?? 'bg-brand text-on-brand';
    // O espaço à direita acompanha a largura do badge, para ele não cobrir o texto.
    const badgeRoom = !hasCount ? 'pr-4' : count > 99 ? 'pr-8' : 'pr-6';

    return (
        <button
            type="button"
            onClick={onClick}
            aria-pressed={isSelected}
            aria-label={`${label}: ${count}`}
            title={label}
            className={`group/chip relative flex h-11 max-w-[220px] shrink-0 cursor-pointer items-center gap-2 rounded-full border pl-4 text-label font-semibold transition-all hover:shadow-md last:mr-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${badgeRoom} ${surface}`}
        >
            {icon && <span aria-hidden="true" className={`material-symbols-outlined text-[20px] transition-transform duration-150 group-hover/chip:scale-115 motion-reduce:transition-none ${isSelected ? '' : iconClassName}`}>{icon}</span>}
            <span className="truncate">{label}</span>
            {hasCount && (
                <span aria-hidden="true" className={`absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-caption font-semibold tabular-nums ${badge}`}>
                    <AnimatedValue memoryKey={memoryKey} value={count} format={formatCount} />
                </span>
            )}
        </button>
    );
};
